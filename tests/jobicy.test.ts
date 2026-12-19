import test from "node:test";
import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { openDiscovery } from "../server/jobicy.ts";
import { getPage, publicAddress, type Reply } from "../server/jobicyHttp.ts";
import { action, openLeads, preview } from "../server/leads.ts";
import { decide, policySchema } from "../server/screen.ts";
import { guides } from "../src/professions.ts";

const query = { industry: "engineering", geo: "apac", tag: "Python, React" };
const sample = (id: number) => ({
  id,
  jobTitle: "Designer",
  companyName: "Cedar Kite",
  url: "https://jobicy.com/jobs/" + id + "-design",
  pubDate: "2026-01-01T10:00:00Z",
  jobDescription: "UNTRUSTED",
  salaryMin: 100,
});
const page = (jobs: unknown[], nextCursor: string | null = null): Reply => ({
  status: 200,
  body: {
    success: true,
    jobs,
    jobCount: jobs.length,
    nextCursor,
    hasMore: !!nextCursor,
  },
});
const hour = 3_600_000;
function fixture(dir?: string) {
  const db = new PGlite(dir);
  let time = Date.parse("2026-01-05T10:00:00Z");
  const responses: (Reply | Error)[] = [],
    calls: URL[] = [];
  const io = {
    get: async (url: URL) => {
      calls.push(url);
      const reply = responses.shift();
      if (reply instanceof Error || !reply) throw reply;
      return reply;
    },
    now: () => time,
    wait: async () => {
      time += 1000;
    },
  };
  return {
    db,
    io,
    responses,
    calls,
    advance: (ms = hour) => {
      time += ms;
    },
  };
}
test("every public keyword suggestion works through the provider validator", async (t) => {
  const { db, io, responses, calls, advance } = fixture();
  t.after(() => db.close());
  const search = await openDiscovery(db, io);
  for (const { terms } of Object.values(guides)) {
    responses.push(page([]));
    await search([], [], { tag: terms, industry: "", geo: "" });
    const params = calls.pop()!.searchParams;
    assert.deepEqual(
      Object.fromEntries(params),
      terms ? { count: "100", tag: terms } : { count: "100" },
    );
    advance();
  }
});
test("only fixed public HTTPS and unicast DNS answers", async () => {
  for (const ip of [
    "0.0.0.0",
    "127.0.0.1",
    "10.0.0.1",
    "169.254.169.254",
    "172.16.0.1",
    "192.168.1.1",
    "::1",
    "fd00::1",
    "fe80::1",
    "::ffff:127.0.0.1",
    "2001:db8::1",
    "2002::1",
    "not an IP",
  ])
    assert.equal(publicAddress(ip), false, ip);
  assert.ok(publicAddress("1.1.1.1") && publicAddress("2606:4700:4700::1111"));
  for (const url of [
    "https://user@jobicy.com/api/jobs",
    "https://jobicy.com/redirect",
    "https://jobicy.com.example.org/api/jobs",
    "http://jobicy.com/api/jobs",
  ])
    await assert.rejects(getPage(new URL(url)), /Destination/);
});
test("on demand, paused policy, serial cursor, partial replay, selective commit and missing result", async (t) => {
  const { db, io, responses, calls, advance } = fixture();
  t.after(() => db.close());
  const search = await openDiscovery(db, io),
    store = await openLeads(db);
  const old = {
    checked: "2026-01-01",
    failures: {},
    results: [
      {
        company: "Old",
        title: "Designer",
        url: "https://jobicy.com/jobs/1-old",
        portal: "Jobicy",
      },
    ],
  };
  await store.add(preview(old, []).rows);
  const saved = (await store.list())[0];
  await store.edit(saved.id, 1, { note: "Preserve", dismissed: true });
  assert.equal((await search([], [])).health.attempt, undefined);
  for (const block of ["jobicy", "jobicy.com"])
    assert.ok((await search([block], [], query)).paused);
  for (const bad of [
    { ...query, url: "https://example.org" },
    { ...query, tag: "a@b.org" },
    { ...query, geo: "../../" },
  ])
    await assert.rejects(search([], [], bad));
  assert.equal(calls.length, 0);
  const cursor = "SENSITIVE +/=&";
  responses.push(
    page([sample(1), sample(2)], cursor),
    page(
      [
        sample(2),
        { ...sample(3), url: "https://jobicy.com/jobs/example-role" },
      ],
      cursor,
    ),
  );
  const [r, other] = await Promise.all([
    search([], await store.list(), query),
    search([], [], query),
  ]);
  assert.equal(other.report, undefined);
  assert.equal(calls.length, 2);
  assert.equal(
    calls[0].href,
    "https://jobicy.com/api/jobs?count=100&industry=engineering&geo=apac&tag=Python%2C+React",
  );
  assert.equal(calls[1].searchParams.get("cursor"), cursor);
  assert.equal(io.now() - r.health.attempt!, 1000);
  assert.ok(r.report?.partial);
  assert.deepEqual(r.report.existing, [true, false, false]);
  assert.equal(r.report.skips.duplicate, 1);
  assert.doesNotMatch(JSON.stringify(r), /SENSITIVE|UNTRUSTED|salaryMin/);
  assert.equal((await store.list()).length, 1);
  const data = {
    ...old,
    results: r.report.rows.map((e) => ({
      ...e,
      portal: e.provider,
      posted_date: e.published,
    })),
  };
  await Promise.all(
    [0, 1].map(() =>
      action(store, { op: "commit", data, selected: [0, 2] }, []),
    ),
  );
  assert.equal((await store.list()).length, 2);
  advance();
  responses.push(page([]));
  const empty = await search([], await store.list(), query);
  assert.equal(empty.report?.rows.length, 0);
  assert.ok(empty.health.success);
  const leads = await store.list();
  assert.ok(leads[1].dismissed);
  assert.equal(leads[1].note, "Preserve");
  assert.equal(leads[0].jobicyId, 3);
  assert.equal(leads[0].published, sample(3).pubDate);
});
test("hourly budget, retry-after survives reopening, manual retry starts fresh, timeout and schema errors stop", async (t) => {
  const { db, io, responses, calls, advance } = fixture();
  t.after(() => db.close());
  const search = await openDiscovery(db, io);
  responses.push(page([sample(1)], "token"), {
    status: 429,
    retryAfter: "7200",
    body: "SECRET",
  });
  const limited = await search([], [], query);
  assert.ok(limited.report?.partial);
  assert.equal(limited.report.rows.length, 1);
  assert.equal(limited.health.until, io.now() + 2 * hour);
  assert.match(limited.health.message, /rate limit/);
  const retry = await openDiscovery(db, io);
  advance();
  assert.equal((await retry([], [], query)).report, undefined);
  assert.equal(calls.length, 2);
  advance();
  responses.push(page([sample(1)], "token"), { status: 400 });
  assert.match((await retry([], [], query)).health.message, /Cursor/);
  for (const [status, message] of [
    [new Error("SECRET"), /timed out/],
    [{ status: 200, body: { jobs: [] } }, /Unexpected/],
    [{ status: 403 }, /denied/],
    [{ status: 302 }, /unavailable/],
  ] as const) {
    advance();
    responses.push(status);
    const failed = await retry([], [], query);
    assert.ok(failed.report?.partial);
    assert.match(failed.health.message, message);
    assert.doesNotMatch(JSON.stringify(failed), /SECRET/);
    assert.equal(calls.at(-1)!.searchParams.has("cursor"), false);
    assert.equal(failed.health.until, io.now() + hour);
  }
  advance();
  responses.push(
    page([sample(1)], "a"),
    page([sample(2)], "b"),
    page([sample(3)], "c"),
  );
  const capped = await retry([], [], query);
  assert.equal(capped.report?.rows.length, 3);
  assert.match(capped.health.message, /limit/);
  advance();
  responses.push(page([sample(1)], "a"), page([sample(1)], "b"));
  assert.match((await retry([], [], query)).health.message, /Repeated/);
  advance();
  responses.push(page([sample(2)], "x"));
  let enabled = true;
  const paused = await retry([], [], query, async () => {
    const ok = enabled;
    enabled = false;
    return ok;
  });
  assert.match(paused.health.message, /Settings/);
  assert.equal(paused.report?.rows.length, 1);
});
test("reject invalid or expired results, compute expiry at decision time", async (t) => {
  const { db, io, responses } = fixture();
  t.after(() => db.close());
  await openLeads(db);
  const search = await openDiscovery(db, io);
  responses.push(
    page([
      { ...sample(1), expiryDate: "2026-01-03T00:00:00Z" },
      { ...sample(2), url: "https://example.org/jobs/2" },
      { ...sample(3), expiryDate: "bad" },
      { ...sample(4), expiryDate: "2026-01-06T00:00:00Z" },
    ]),
  );
  const result = await search([], [], query);
  assert.equal(result.report?.rows.length, 1);
  assert.equal(result.report.skips.invalid, 2);
  const lead = {
    ...result.report.rows[0],
    note: "",
    version: 1,
    id: "demo",
    dismissed: false,
  };
  const policy = policySchema.parse({});
  assert.equal(
    decide(lead, policy, [], [], new Date(io.now())).status,
    "Research",
  );
  assert.equal(
    decide(lead, policy, [], [], new Date(io.now() + 24 * hour)).status,
    "Excluded",
  );
});
test("reconcile saved report deadlines by provider ID and original URL without a commit, even across restart and disappearance", async () => {
  const dir = await mkdtemp(join(tmpdir(), "cw-deadlines-"));
  const { db, io, responses, advance } = fixture(dir);
  let owner = db;
  try {
    const store = await openLeads(db),
      search = await openDiscovery(db, io);
    const policy = policySchema.parse({ timeZone: "UTC" });
    const reference = (i: number) => ({
      company: "Cedar Kite",
      portal: "Jobicy",
      title: "Designer",
      url: "https://jobicy.com/jobs/" + i + "-old",
    });
    await store.add(
      preview(
        {
          checked: "2026-01-01",
          failures: {},
          results: [
            reference(1),
            reference(2),
            reference(3),
            {
              ...reference(4),
              url: "https://jobicy.com/jobs/example-role",
              jobicyId: 4,
            },
          ],
        },
        [],
      ).rows,
    );
    const first = (await store.list()).find((r) => r.url === reference(1).url)!;
    await store.edit(first.id, 1, { note: "Keep history", dismissed: false });
    await store.review(
      {
        id: first.id,
        version: 2,
        facts: {
          official: "https://example.org/careers",
          excerpt: "Remote role",
          checked: new Date().toISOString().slice(0, 10),
          open: "Yes",
          guard: "Yes",
          location: "Yes",
          requirements: "Yes",
        },
      },
      policy,
      [],
    );
    const before = (await store.list()).find((r) => r.id === first.id)!;
    assert.equal(decide(before, policy, [], []).status, "Qualified");
    const past = "2026-01-02T00:00:00Z",
      future = "2099-01-02T00:00:00Z";
    responses.push(
      page([
        sample(1),
        { ...sample(1), expiryDate: past },
        { ...sample(2), expiryDate: future },
        { ...sample(3), expiryDate: past, url: "https://example.org/jobs/3" },
        {
          ...sample(4),
          url: "https://jobicy.com/jobs/example-role",
          expiryDate: past,
        },
      ]),
    );
    const result = await search([], await store.list(), query);
    assert.deepEqual(
      result.report?.rows.map((r) => r.jobicyId),
      [2],
    );
    assert.match(result.health.message, /Saved deadlines updated: 3/);
    const current = (await store.list()).find((r) => r.id === before.id)!;
    assert.deepEqual(current, { ...before, expires: past });
    assert.equal(decide(current, policy, [], []).status, "Excluded");
    await db.close();
    owner = new PGlite(dir);
    const reopened = await openLeads(owner),
      retry = await openDiscovery(owner, io);
    advance();
    responses.push(page([]));
    await retry([], await reopened.list(), query);
    const [slug, untouched, later, expired] = await reopened.list();
    assert.deepEqual(expired, current);
    assert.equal(untouched.expires, undefined);
    assert.equal(slug.expires, past);
    assert.equal(later.expires, future);
    assert.equal(
      decide(later, policy, [], [], new Date(future)).status,
      "Excluded",
    );
    assert.equal(
      decide(later, policy, [], [], new Date(io.now())).status,
      "Research",
    );
  } finally {
    await owner.close();
    await rm(dir, { recursive: true, force: true });
  }
});
