import test from "node:test";
import assert from "node:assert/strict";
import { openProfile, profileSchema } from "../server/profile.ts";
import { PGlite } from "@electric-sql/pglite";
import { openStore } from "../server/store.ts";
import {
  effective,
  screen,
  evidenceSchema,
  policySchema,
  dateAt,
  decide,
} from "../server/screen.ts";
import { manual } from "../server/leads.ts";
const policy = policySchema.parse({ timeZone: "UTC", currency: "EUR" });
const day = dateAt("UTC");
const evidence = evidenceSchema.parse({
  official: "https://example.org",
  excerpt: "Open for planners",
  checked: day,
  guard: "Yes",
  open: "Yes",
  requirements: "Yes",
  location: "Yes",
});
const profile = profileSchema.parse({
  preferences: {
    role: { priority: "Preferred", value: "Planner" },
    arrangement: { priority: "Required", value: "Remote" },
  },
});
const saved = { version: 1, revision: 1, profile };
test("older profiles retain matching rules and examples when guidance changes", async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  const store = await openProfile(db);
  const example = {
    origin: "Volunteer",
    task: "Flyer",
    action: "Adjusted type",
    result: "Printed a proof",
    link: "",
    verified: true,
    share: false,
  };
  const old = { preferences: profile.preferences, examples: [example] };
  await db.query("INSERT INTO career_profile VALUES (true,4,3,$1)", [old]);
  const current = await store.load();
  assert.deepEqual(current.profile, {
    ...old,
    profession: "Custom role",
    stage: "Choose later",
  });
  for (const invalid of [{ profession: "__proto__" }, { stage: "School" }])
    await assert.rejects(
      store.save({ version: 4, profile: { ...old, ...invalid } }, false),
    );
  const next = {
    ...old,
    profession: "Operations coordinator",
    stage: "Career changer",
  };
  await store.save({ version: 4, profile: next }, false);
  assert.deepEqual(await store.load(), {
    version: 5,
    revision: 3,
    profile: next,
  });
});
const facts = evidenceSchema.parse({
  ...evidence,
  matches: { arrangement: "Yes", role: "Yes" },
});

test("required settings hold or exclude, preferred answers only rank after eligibility", () => {
  const p = effective(policy, saved);
  assert.equal(screen("Vacancy", evidence, p, []).status, "Hold");
  assert.equal(screen("Invitation", evidence, p, []).status, "Hold");
  assert.equal(
    screen("Vacancy", { ...facts, matches: { arrangement: "No" } }, p, [])
      .status,
    "Excluded",
  );
  assert.equal(
    screen(
      "Vacancy",
      { ...facts, matches: { arrangement: "Yes", role: "No" } },
      p,
      [],
    ).preferred,
    0,
  );
  assert.equal(screen("Vacancy", facts, p, []).preferred, 1);
  assert.equal(
    screen("Vacancy", { ...facts, location: "No" }, p, []).preferred,
    undefined,
  );
  assert.equal(screen("Vacancy", facts, p, ["example.org"]).status, "Hold");
  assert.equal(
    screen("Invitation", { ...facts, location: "Unknown" }, p, []).status,
    "Exploratory",
  );
  assert.equal(
    screen(
      "Vacancy",
      evidence,
      effective(policy, { ...saved, revision: 0 }),
      [],
    ).status,
    "Qualified",
  );
});
test("monthly, annual and paid-hour comparisons preserve precision and preferred pay never excludes", () => {
  const target = {
    value: "2600",
    currency: "EUR",
    period: "month",
    priority: "Required",
  };
  const p = (patch = {}) =>
    effective(policy, {
      ...saved,
      profile: profileSchema.parse({
        preferences: { pay: { ...target, ...patch } },
      }),
    });
  const base = evidenceSchema.parse({
    ...evidence,
    low: "31200",
    currency: "EUR",
    period: "year",
    payProof: "Gross guaranteed",
  });
  assert.equal(screen("Vacancy", base, p(), []).status, "Excluded");
  assert.equal(
    screen("Vacancy", base, p({ inclusive: true }), []).status,
    "Qualified",
  );
  assert.equal(
    screen("Vacancy", { ...base, low: "31200.00000001" }, p(), []).status,
    "Qualified",
  );
  assert.equal(
    screen("Vacancy", { ...base, period: "hour", low: "15" }, p(), []).status,
    "Hold",
  );
  assert.equal(
    screen(
      "Vacancy",
      { ...base, period: "hour", low: "15", hours: "40" },
      p(),
      [],
    ).status,
    "Excluded",
  );
  assert.equal(
    screen("Vacancy", base, p({ priority: "Preferred" }), []).status,
    "Qualified",
  );
  assert.equal(
    screen("Vacancy", base, p({ priority: "Preferred" }), []).preferred,
    0,
  );
  assert.equal(
    screen("Vacancy", base, p({ priority: "Preferred", inclusive: true }), [])
      .preferred,
    1,
  );
});
test("profile validation, optimistic concurrency and configured gate survive guided review", async () => {
  const db = await openStore([], [], undefined);
  try {
    const original = await db.profile.load();
    assert.equal(original.version, 0);
    const input = { version: 0, profile };
    const results = await Promise.allSettled([
      db.profile.save(input, false),
      db.profile.save(input, false),
    ]);
    assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
    assert.deepEqual(await db.profile.load(), saved);
    const example = {
      origin: "School",
      task: "Plan a garden",
      action: "Drew a map",
      result: "Reviewed on site",
    };
    await assert.rejects(
      db.profile.save(
        {
          version: 1,
          profile: {
            examples: [{ ...example, link: "https://user:pass@example.org" }],
          },
        },
        false,
      ),
    );
    await assert.rejects(
      db.profile.save(
        {
          version: 1,
          profile: { preferences: { pay: { priority: "Required" } } },
        },
        false,
      ),
    );
    await assert.rejects(
      db.profile.save(
        { version: 1, profile: { preferences: { zone: { value: "UTC" } } } },
        true,
      ),
    );
    await assert.rejects(
      db.profile.save(
        {
          version: 1,
          profile: { preferences: { pay: { value: "1", currency: "JPY" } } },
        },
        true,
      ),
    );
    await assert.rejects(
      db.profile.save(
        { version: 1, profile: { preferences: { gate: "" } } },
        true,
      ),
    );
    const second = await db.profile.save(
      { version: 1, profile: { ...profile, examples: [example] } },
      true,
    );
    assert.equal(second.revision, 1);
    assert.equal(second.profile.examples[0].verified, false);
    assert.equal(second.profile.examples[0].share, false);
    const gated = effective(
      { ...policy, gate: "fixture", minimum: "25" },
      second,
    );
    assert.equal(gated.gate, "fixture");
    assert.equal(gated.minimum, "25");
    await db.leads.add([
      manual(
        { company: "Grove", kind: "Vacancy", url: "https://grove.example" },
        [],
      ),
    ]);
    const [lead] = await db.leads.list();
    const review = {
      ...lead,
      facts: { ...facts, low: "27", currency: "EUR", payProof: "Confirmed" },
    };
    await assert.rejects(db.leads.review(review, gated, []), /Conflict/);
    await db.leads.review({ ...review, profileRevision: 1 }, gated, []);
    const [item] = await db.leads.list();
    assert.equal(decide(item, gated, [], []).status, "Hold");
    const receipt = {
      digest: item.reviews![0].digest,
      policy: "fixture",
      checked: day,
      verdict: "pass" as const,
      reason: "Confirmed",
    };
    assert.equal(decide(item, gated, [], [receipt]).status, "Qualified");
    const changed = await db.profile.save({ version: 2, profile: {} }, true);
    assert.equal(changed.revision, 2);
    assert.equal(
      decide(
        item,
        effective({ ...policy, gate: "fixture", minimum: "25" }, changed),
        [],
        [receipt],
      ).status,
      "Hold",
    );
  } finally {
    await db.close();
  }
});
