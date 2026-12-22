import { test } from "node:test";
import assert from "node:assert/strict";
import { openStore } from "../server/store.ts";
import * as model from "../src/clients.ts";

const raw = {
  company: "North",
  source: "Community",
  url: "https://north.example/project",
  need: "Looking for a freelancer to integrate our CRM",
  lane: "Buyer" as const,
  published: "2026-01-01T00:00:00Z",
};
test("client desk is private, revision checked and independent of jobs", async () => {
  const db = await openStore([], [], undefined, undefined, ["paused.example"]);
  try {
    assert.ok("clients" in db);
    const api = db.clients as (input?: unknown) => Promise<any>;
    const report = { format: "client-research/1", items: [raw] };
    const preview = await api({ preview: report });
    assert.equal(preview[0].company, "North");
    assert.equal((await api()).items.length, 0);
    await assert.rejects(
      api({ preview: { ...report, items: [{ ...raw, paid: "100" }] } }),
    );
    await assert.rejects(
      api({
        preview: {
          ...report,
          items: [{ ...raw, url: "https://paused.example/" }],
        },
      }),
    );
    const saved = await api({ save: raw });
    assert.equal(saved.items[0].revision, 1);
    await assert.rejects(
      api({ save: { ...raw, url: raw.url + "#again" } }),
      /Conflict/,
    );
    await assert.rejects(
      api({ save: { ...raw, company: "North LLC", url: raw.url + "2" } }),
      /Conflict/,
    );
    await assert.rejects(api({ save: { ...saved.items[0], paid: "1.234" } }));
    await assert.rejects(
      api({ save: { ...saved.items[0], route: "Approved" } }),
    );
    const next = await api({
      save: {
        ...saved.items[0],
        lane: "Referral",
        referrer: "Former partner",
        events: ["Conversation", "Contract"],
        paid: "123.05",
      },
    });
    assert.equal(next.items[0].revision, 2);
    await assert.rejects(api({ save: saved.items[0] }), /Conflict/);
    assert.equal((await db.leads.list()).length, 0);
  } finally {
    await db.close();
  }
});
test("commercial rank ignores route quality, uses 24/72 hour windows and excludes future timestamps", async () => {
  assert.ok("clientRank" in model);
  const rank = model.clientRank;
  const at = Date.parse(raw.published);
  const solid = {
    ...raw,
    budget: "$350",
    deadline: "Friday",
    fit: "CRM sync",
    request: "Paid project" as const,
  };
  const best = rank(solid, at);
  assert.equal(best.score, 100);
  assert.equal(rank({ ...solid, route: "Blocked" }, at).score, best.score);
  assert.ok(rank(solid, at + 24 * 3600000 + 1).score < best.score);
  assert.ok(
    rank(solid, at + 72 * 3600000 + 1).score <
      rank(solid, at + 72 * 3600000).score,
  );
  assert.equal(rank(solid, at - 1).freshness, 0);
  assert.equal(rank(raw, at).service, "Integration");
});
test("source totals count only recorded milestones and sum paid cents", () => {
  assert.ok("clientTotals" in model);
  const totals = model.clientTotals([
    { ...raw, events: ["Estimate"], paid: "0.10" },
    { ...raw, events: ["Contract"], paid: "0.20" },
  ]);
  assert.equal(totals[0].cents, 30);
  assert.equal(totals[0].counts.Conversation, 0);
  assert.equal(totals[0].counts.Contract, 1);
});
test("feed discovery ignores stale revisions and paused destinations, suggests a relevant sample", async () => {
  const source = { company: "Partner", url: "https://partner.example/news" };
  const db = await openStore(
    [source],
    [{ name: "Calendar", proof: "Sample", terms: ["booking"] }],
    undefined,
    undefined,
    ["jobicy"],
  );
  const scan = (title: string, url = "/request") =>
    db.scan(
      async () =>
        "<rss><channel><item><guid>first</guid><title>" +
        title +
        "</title><link>" +
        url +
        "</link></item></channel></rss>",
    );
  const desk = async () => {
    const result = await db.clients();
    if (Array.isArray(result)) throw Error("Expected desk");
    return result;
  };
  try {
    await scan("Looking for a freelance booking developer");
    const first = await desk();
    assert.equal(first.suggestions[0]?.sample, "Calendar");
    assert.equal(first.suggestions[0]?.lane, "Buyer");
    assert.equal(first.items.length, 0);
    await scan("Seeking subcontractors for booking development");
    assert.equal((await desk()).suggestions[0]?.lane, "Agency");
    await db.review((await db.state()).changes[0].id, "dismissed");
    assert.equal((await desk()).found, 0);
    await scan("Need help with CRM integration", "https://jobicy.com/listing");
    assert.equal((await desk()).found, 0);
  } finally {
    await db.close();
  }
});
test("saving the latest link suppresses older revisions, known buyers and duplicate imports", async () => {
  const db = await openStore(
    [{ company: "North", url: "https://north.example/feed" }],
    [],
  );
  const scan = (path: string) =>
    db.scan(
      async () =>
        "<rss><channel><item><guid>request</guid><title>Seeking freelance developer</title><link>/" +
        path +
        "</link></item></channel></rss>",
    );
  const found = async () => {
    const result = await db.clients();
    if (Array.isArray(result)) throw Error("Expected desk");
    return result.found;
  };
  try {
    await scan("first");
    await scan("second");
    await db.clients({
      save: {
        ...raw,
        company: "Publisher override",
        url: "https://north.example/second",
        route: "Blocked",
      },
    });
    assert.equal(await found(), 0);
    await db.clients({ save: { ...raw, route: "Blocked" } });
    await scan("third");
    assert.equal(await found(), 0);
    const preview = {
      format: "client-research/1",
      items: [
        { ...raw, company: "North, LLC.", url: "https://north.example/fourth" },
      ],
    };
    assert.deepEqual(await db.clients({ preview }), []);
  } finally {
    await db.close();
  }
});
test("desktop package includes both client modules", async () => {
  const { readFile } = await import("node:fs/promises");
  const script = await readFile("desktop/package.mjs", "utf8");
  for (const folder of ["src", "server"]) {
    const part = script
      .split('include("' + folder + '/" + name')[0]
      .split("for (const name of [")
      .at(-1)!;
    assert.ok(part.includes('"clients"'), folder);
  }
});
