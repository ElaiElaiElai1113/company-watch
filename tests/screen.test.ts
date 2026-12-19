import test from "node:test";
import assert from "node:assert/strict";
import { screen, policySchema, evidenceSchema } from "../server/screen.ts";
import { action, manual } from "../server/leads.ts";
import { openStore } from "../server/store.ts";
import { dateAt } from "../server/screen.ts";
const policy = policySchema.parse({
  currency: "EUR",
  minimum: "15",
  timeZone: "UTC",
});
const day = "2031-05-08";
const now = new Date(day + "T14:00:00Z");
const facts = evidenceSchema.parse({
  official: "https://example.org/jobs",
  excerpt: "Remote engineering team, salaried",
  checked: day,
  open: "Yes",
  location: "Yes",
  requirements: "Yes",
  guard: "Yes",
  currency: "EUR",
  low: "3120",
  period: "month",
  hours: "40",
  payProof: "Guaranteed gross, hours confirmed",
  fit: [90, 80, 50, 85],
  fitProof: "Scheduling and webhook tests",
});
function check(
  overrides: Record<string, unknown> = {},
  kind = "Vacancy",
  paused: string[] = [],
) {
  return screen(
    kind,
    evidenceSchema.parse({ ...facts, ...overrides }),
    policy,
    paused,
    now,
  );
}
test("strict floor and daily review never use rounded displays", () => {
  assert.equal(check().score, 80);
  assert.equal(check().status, "Qualified");
  for (const patch of [
    { hours: "" },
    { currency: "GBP" },
    { checked: "2031-05-07" },
    { location: "Unknown" },
    { low: "2600", high: "3120" },
    { guard: "Unknown" },
  ])
    assert.equal(check(patch).status, "Hold");
  for (const patch of [
    { low: "2600" },
    { location: "No" },
    { deadline: day + "T13:59:59Z" },
    { open: "No" },
  ])
    assert.equal(check(patch).status, "Excluded");
  assert.equal(check({ low: "2600.000001" }).status, "Qualified");
  assert.equal(
    check({
      currency: "GBP",
      fx: "1",
      fxDate: day,
      fxUrl: "https://example.org/fx",
    }).status,
    "Qualified",
  );
  assert.equal(check({}, "Vacancy", ["example.org"]).status, "Hold");
  assert.equal(check({}, "News").status, "Research");
  assert.equal(
    check({ location: "Unknown" }, "Invitation").status,
    "Exploratory",
  );
  assert.equal(check({ location: "No" }, "Invitation").status, "Excluded");
  assert.equal(check({}, "Invitation").score, undefined);
});
test("private receipts bind the exact evidence, rules and day", async () => {
  const db = await openStore([], [], undefined);
  try {
    const locked = { ...policy, gate: "fixture-1" };
    const day = dateAt("UTC");
    const run = (
      op: string,
      data?: unknown,
      receipts: unknown[] = [],
      p = locked,
    ) => action(db.leads, { op, data }, [], p, receipts as never);
    const get = async () => (await db.leads.list())[0];
    await db.leads.add([
      manual(
        { company: "Sample", kind: "Vacancy", url: "https://example.org" },
        [],
      ),
    ]);
    const one = await get();
    await run("review", { ...one, facts: { ...facts, checked: day } });
    const reviewed = await get();
    const receipt = {
      digest: reviewed.reviews![0].digest,
      checked: day,
      policy: locked.gate,
      verdict: "pass",
      reason: "Reviewed",
    };
    const status = async (receipts: unknown[], p = locked) => {
      const result = await run("list", undefined, receipts, p);
      if (!result.items) throw Error();
      return result.items[0].decision.status;
    };
    assert.equal(await status([]), "Hold");
    assert.equal(await status([receipt]), "Qualified");
    assert.equal(await status([receipt, receipt]), "Hold");
    assert.equal(
      await status([{ ...receipt, verdict: "exclude" }]),
      "Excluded",
    );
    assert.equal(await status([{ ...receipt, checked: "2000-01-01" }]), "Hold");
    assert.equal(
      await status([receipt], { ...locked, inclusive: true }),
      "Hold",
    );
    await run("review", {
      ...reviewed,
      facts: { ...facts, checked: day, excerpt: "New terms" },
    });
    assert.equal(await status([receipt]), "Hold");
    assert.equal((await get()).reviews!.length, 2);
    await assert.rejects(
      action(db.leads, { op: "list" }, []),
      /private policy/,
    );
  } finally {
    await db.close();
  }
});
