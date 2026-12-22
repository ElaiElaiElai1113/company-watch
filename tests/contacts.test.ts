import test from "node:test";
import assert from "node:assert/strict";
import { manual } from "../server/leads.ts";
import { openStore } from "../server/store.ts";
import {
  acceptsOutreach,
  restrictions,
  matches,
  type Route,
  type Context,
} from "../server/contacts.ts";
import { dateAt, policySchema } from "../server/screen.ts";
import { mkdtemp, readFile, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

const policy = policySchema.parse({});
const checked = dateAt(policy.timeZone);
const source = "https://cedar.example/careers";
const route: Route = {
  channel: "Email",
  domain: "cedar.example",
  source,
  second: "https://cedar.example/team",
  aliases: ["Forest Kit"],
  destination: "jobs@cedar.example",
  published: "mailto:jobs@cedar.example?subject=Design%20intern",
  subject: "Design intern",
  instructions: "Include your title",
  purpose: "Applications",
  history: "No previous contact",
  reviewer: "Tester",
  reference: "Archive and records",
  checked,
  writing: "Unaided",
  verified: true,
  independent: true,
};
const form: Route = {
  ...route,
  channel: "Form",
  purpose: "Form only",
  destination: source,
  published: source,
  subject: "",
};
test("only confirmed official channels, date, purpose and exact subject pass", () => {
  const check = (v: Partial<Route>, blocks: string[] = []) =>
    restrictions("Vacancy", { ...route, ...v }, blocks, checked);
  assert.deepEqual(check({}), []);
  assert.deepEqual(check(form), []);
  for (const v of [
    { purpose: "Form only" },
    { history: "Unsure" },
    { history: "Yes" },
    { verified: false },
    { independent: false },
    { second: source + "?view=2" },
    { second: "" },
    { second: "https://example.org" },
    { subject: "wrong" },
    { checked: "2001-01-01" },
    { published: route.published + "&bcc=other@cedar.example" },
    { published: "mailto:jobs@cedar.example?subject=%XX" },
    {
      destination: "support@cedar.example",
      published: "support@cedar.example",
    },
    { ...form, destination: "http://invalid.test" },
    { writing: "Unknown" },
  ] as Partial<Route>[])
    assert.ok(check(v).length);
  assert.ok(check({}, ["cedar.example"]).length);
  assert.ok(restrictions("Invitation", route, [], checked).length);
});
test("name collisions, domain and transitive alias links hold across roles", () => {
  const stop = {
    company: "Cedar-Kite Ltd.",
    aliases: ["Birch Studio"],
    email: "jobs@cedar.example",
    reference: "Notice",
    status: "Bounced" as const,
    checked,
  };
  for (const company of ["CedarKite LLC", "Birch studio", "Forest"])
    assert.equal(
      matches(
        { company, aliases: [] },
        [{ company: "Forest", aliases: ["Birch Studio"] }],
        [stop],
      ).length,
      1,
    );
  assert.equal(
    matches(
      { company: "Other", aliases: [], domain: "jobs.cedar.example" },
      [],
      [stop],
    ).length,
    1,
  );
});
test("dated checks survive replay, recheck evidence, files and lasting restrictions", async () => {
  const dir = await mkdtemp(join(tmpdir(), "watch-check-"));
  const db = await openStore([], []);
  const ctx: Context = {
    policy,
    dir,
    blocks: [],
    settings: { connected: false },
  };
  const ledger = join(dir, "contact-history.json"),
    results = join(dir, "route-results.json");
  try {
    await db.leads.add(
      ["Designer", "Editor"].map((title) =>
        manual({ company: "Cedar", url: source, kind: "Vacancy", title }, []),
      ),
    );
    const [a, b] = await db.leads.list();
    const facts = {
      official: source,
      checked,
      excerpt: "Apply here",
      open: "Yes",
      guard: "Yes",
      location: "Yes",
      requirements: "Yes",
    };
    for (const lead of [a, b])
      await db.leads.review({ id: lead.id, version: 1, facts }, policy, []);
    const run = (op: string, version: number, data = {}) =>
      db.contacts.action(
        op,
        { id: a.id, leadVersion: 2, version, ...data },
        ctx,
      );
    const saved = await run("route", 0, { route });
    assert.equal(saved.status, "Manual draft");
    assert.equal(saved.assistance, false);
    assert.equal((await run("check", 1)).status, "Manual draft");
    await assert.rejects(run("route", 0, { route }), /Conflict/);
    assert.equal(
      (await run("route", 1, { route: form })).status,
      "Form checklist",
    );
    assert.equal((await run("route", 2, { route })).status, "Hold");
    await db.leads.review({ id: a.id, version: 2, facts }, policy, []);
    await assert.rejects(run("check", 3), /Conflict/);
    assert.equal((await run("check", 3, { leadVersion: 3 })).status, "Hold");
    ctx.settings = { connected: true, checker: "test" };
    await db.contacts.protect(ctx.settings);
    await assert.rejects(db.contacts.protect({ connected: false }));
    const current = await run("route", 3, { route, leadVersion: 3 });
    assert.equal(current.status, "Hold");
    const check = () => run("check", 4, { leadVersion: 3 });
    const receipt = {
      digest: current.review!.digest,
      checker: "test",
      checked,
      verdict: "pass",
      reference: "Checklist",
    };
    await writeFile(results, JSON.stringify([receipt]));
    assert.equal((await check()).status, "Hold");
    for (const invalid of ["broken", "null", "[{}]", " ".repeat(2000001)]) {
      await writeFile(ledger, invalid);
      assert.equal((await check()).status, "Hold");
    }
    await writeFile(ledger, "[]");
    assert.equal((await check()).status, "Manual draft");
    for (const rows of [
      [receipt, receipt],
      [{ ...receipt, verdict: "hold" }],
      [{ ...receipt, checked: "2001-01-01" }],
      [],
    ]) {
      await writeFile(results, JSON.stringify(rows));
      assert.equal((await check()).status, "Hold");
    }
    await writeFile(results, JSON.stringify([receipt]));
    ctx.settings = { connected: true, checker: "outreach-v2" };
    const strict = await run("route", 4, { route, leadVersion: 3 });
    const recheck = () => run("check", 5, { leadVersion: 3 });
    const pass = {
      ...receipt,
      checker: "outreach-v2",
      digest: strict.review!.digest,
    };
    const outreach = {
      company: "Cedar",
      to: route.destination,
      subject: route.subject,
      source,
      second: route.second,
      grade: "A",
      dns: "mx",
      mailbox: "unknown",
      basis: "separate_team",
      issued: checked,
    };
    await writeFile(results, JSON.stringify([pass]));
    assert.equal((await recheck()).status, "Hold");
    for (const changed of [
      { company: "Birch" },
      { to: "new@cedar.example" },
      { subject: "New" },
      { source: route.second },
      { second: source },
      { grade: "B" },
      { dns: "timeout" },
      { mailbox: "verified" },
      { basis: "repeated_footer" },
      { issued: "2000-01-01" },
      { issued: "9999-01-01" },
    ]) {
      await writeFile(
        results,
        JSON.stringify([{ ...pass, outreach: { ...outreach, ...changed } }]),
      );
      assert.equal((await recheck()).status, "Hold");
    }
    await writeFile(results, JSON.stringify([{ ...pass, outreach }]));
    assert.equal((await recheck()).status, "Manual draft");
    const ago = (days: number) =>
      new Date(Date.parse(checked) - days * 86400000)
        .toISOString()
        .slice(0, 10);
    for (const [change, status] of [
      [{ grade: "A+", issued: ago(30) }, "Manual draft"],
      [{ grade: "A+", issued: ago(31) }, "Hold"],
      [{ issued: ago(60), active: true }, "Manual draft"],
      [{ issued: ago(31) }, "Hold"],
      [{ issued: ago(61), active: true }, "Hold"],
      [{ issued: ago(12), active: false }, "Hold"],
      [
        {
          grade: "B",
          issued: undefined,
          posting_issued: ago(4),
          manual_checked: checked,
          role: "QA",
          active: true,
        },
        "Hold",
      ],
    ] as const) {
      await writeFile(
        results,
        JSON.stringify([{ ...pass, outreach: { ...outreach, ...change } }]),
      );
      assert.equal((await recheck()).status, status);
    }
    await writeFile(results, JSON.stringify([{ ...pass, outreach }]));
    const item = {
      company: "Forest Kit Inc.",
      checked,
      reference: "archive",
      status: "Sent",
    };
    await writeFile(ledger, JSON.stringify([item]));
    assert.equal((await recheck()).status, "Hold");
    const data = JSON.stringify([{ ...item, status: "Bounced" }]);
    await writeFile(ledger, data);
    assert.equal((await recheck()).status, "Blocked");
    assert.equal(await readFile(ledger, "utf8"), data);
    await writeFile(ledger, "[]");
    assert.equal(
      (await run("route", 0, { id: b.id, route: form })).status,
      "Blocked",
    );
    await run("stop", 1, {
      id: b.id,
      stop: { checked, reference: "ref", status: "Opt-out" },
    });
    assert.match((await recheck()).reasons.join(" "), /Opt-out/);
  } finally {
    await db.close();
    await rm(dir, { recursive: true, force: true });
  }
});
test("form hosts respect domain stops without joining shared tenants, and refusals need new evidence", async () => {
  const db = await openStore([], []);
  const ctx: Context = {
    policy,
    dir: "",
    blocks: [],
    settings: { connected: false },
  };
  try {
    const add = async (company: string, domain: string) => {
      const official = "https://" + domain + "/careers";
      await db.leads.add([
        manual({ company, url: official, kind: "Vacancy" }, []),
      ]);
      const { id } = (await db.leads.list())[0];
      const facts = {
        official,
        checked,
        excerpt: "Apply here",
        open: "Yes",
        guard: "Yes",
        location: "Yes",
        requirements: "Yes",
      };
      await db.leads.review({ id, version: 1, facts }, policy, []);
      const submit = (
        version: number,
        destination: string,
        purpose = "Applications",
        leadVersion = 2,
      ) =>
        db.contacts.action(
          "route",
          {
            id,
            leadVersion,
            version,
            route: {
              ...form,
              aliases: [],
              source: official,
              domain,
              second: "",
              destination,
              published: destination,
              purpose,
            },
          },
          ctx,
        );
      return { id, facts, submit };
    };
    const old = await add("Former", "old.example");
    await old.submit(0, "https://forms.example/former");
    await db.contacts.action(
      "stop",
      {
        id: old.id,
        leadVersion: 2,
        version: 1,
        stop: {
          domain: "old.example",
          checked,
          status: "Opt-out",
          reference: "Notice",
        },
      },
      ctx,
    );
    const current = await add("New", "new.example");
    const shared = "https://forms.example/new";
    assert.equal((await current.submit(0, shared)).status, "Form checklist");
    const blocked = await current.submit(1, "https://apply.old.example/jobs");
    await current.submit(2, shared, "Not invited");
    const refused = await current.submit(3, shared);
    assert.deepEqual([blocked.status, refused.status], ["Blocked", "Hold"]);
    await db.leads.review(
      { id: current.id, version: 2, facts: current.facts },
      policy,
      [],
    );
    assert.equal(
      (await current.submit(4, shared, "Applications", 3)).status,
      "Form checklist",
    );
  } finally {
    await db.close();
  }
});

test("undated introductions need manual review and a separately dated vacancy", () => {
  const item = {
    company: "Cedar",
    source,
    second: route.second,
    to: route.destination,
    subject: route.subject,
    grade: "B",
    basis: "separate_posting",
    dns: "mx",
    mailbox: "unknown",
    active: true,
    posting_issued: checked,
    manual_checked: checked,
    role: "QA",
  };
  const intro: Route = { ...route, purpose: "Introductions" };
  assert.ok(acceptsOutreach(item, intro, "Cedar", checked));
  assert.ok(!acceptsOutreach(item, route, "Cedar", checked));
  for (const change of [
    { manual_checked: "2000-01-01" },
    { issued: checked },
    { posting_issued: "2001-01-01" },
    { basis: "separate_team" },
    { active: false },
    { role: "" },
  ])
    assert.ok(
      !acceptsOutreach({ ...item, ...change }, intro, "Cedar", checked),
    );
});
