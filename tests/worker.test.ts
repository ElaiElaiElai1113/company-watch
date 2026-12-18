import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseFeed, read } from "../server/feed.ts";
import { openStore } from "../server/store.ts";
import { brief, matches } from "../src/model.ts";
const source = { company: "Orbit", url: "https://example.org/news" };
const rss = (title = "Booking") =>
  "<rss><channel><item><guid>one</guid><title>" +
  title +
  "</title><description><![CDATA[<b>two roles</b>]]></description><link>/post</link></item></channel></rss>";
const atom =
  '<feed><entry><id>1</id><title>Release</title><link rel="self" href="/feed"/><link href="/blog"/><updated>2026-01-01T00:00:00Z</updated></entry></feed>';
test("RSS, CDATA, safe links and Atom dates", () => {
  assert.equal(parseFeed(rss(), source.url)[0].summary, "two roles");
  const duplicate = "<rss>" + rss("newest") + rss("older") + "</rss>";
  assert.deepEqual(
    parseFeed(duplicate, source.url).map((e) => e.title),
    ["newest"],
  );
  assert.equal(parseFeed(atom, source.url)[0].url, "https://example.org/blog");
  assert.equal(
    parseFeed(atom, source.url)[0].published,
    "2026-01-01T00:00:00.000Z",
  );
  for (const xml of [
    rss().replace("/post", "javascript:x"),
    "<rss/>",
    "<!DOCTYPE x>" + rss(),
    rss().slice(0, -6),
  ])
    assert.throws(() => parseFeed(xml, source.url));
});
test("case-insensitive exact terms avoid accidental substrings", () => {
  const [entry] = parseFeed(rss(), source.url);
  const p = {
    name: "Scheduling",
    proof: "Regression test",
    terms: ["book", "TWO Roles", "booking"],
  };
  assert.deepEqual(matches(entry, [p])[0].terms, ["TWO Roles", "booking"]);
  assert.equal("verification" in matches(entry, [p])[0], false);
  const checked = { ...p, verification: "Checked two roles locally" };
  assert.equal(matches(entry, [checked])[0].verification, checked.verification);
  assert.deepEqual(matches(entry, [{ ...checked, terms: ["calendar"] }]), []);
});
test("retry temporary failure only up to three times", async () => {
  let tries = 0;
  const result = await read(
    source.url,
    async () => {
      if (++tries < 3) throw Error();
      return atom;
    },
    0,
  );
  assert.equal(result.attempts, 3);
  assert.equal(result.error, null);
  assert.equal(
    (
      await read(
        source.url,
        async () => {
          throw Error();
        },
        0,
      )
    ).attempts,
    3,
  );
  assert.equal((await read(source.url, async () => "<rss/>", 0)).attempts, 1);
});
test("overlapping reads, failed refresh, review persistence, revision history and rollback", async () => {
  const tmp = await mkdtemp(join(tmpdir(), "company-watch-"));
  let db = await openStore([source], [], tmp);
  try {
    const scan = (title?: string) => db.check(source, async () => rss(title));
    await Promise.all([scan(), scan()]);
    const initial = await db.state();
    assert.equal(initial.changes.length, 1);
    const id = initial.changes[0].id;
    assert.ok(await db.review(id, "saved"));
    await db.check(source, async () => "<rss/>");
    const failed = await db.state();
    assert.ok(failed.health[0].error);
    assert.equal(failed.health[0].last, initial.health[0].last);
    await scan();
    await db.close();
    db = await openStore([source], [], tmp);
    const saved = await db.state();
    assert.equal(saved.changes.length, 1);
    assert.equal(saved.changes[0].review, "saved");
    assert.equal(brief(saved.changes[0], []).hiring, "unknown");
    await Promise.all([scan("Group booking"), scan("Group booking")]);
    const updated = await db.state();
    assert.equal(updated.changes.length, 2);
    assert.equal(updated.changes[0].previous?.title, "Booking");
    await scan();
    assert.equal((await db.state()).changes.length, 3);
    assert.equal(await db.review("missing", "saved"), false);
    const title = "x".repeat(499) + "😀";
    const summary = "y".repeat(899) + "😀";
    await db.check(source, async () =>
      rss(title + "more").replace("two roles", summary + "more"),
    );
    const clipped = (await db.state()).changes[0].entry;
    assert.equal(clipped.title, title);
    assert.equal(clipped.summary, summary);
  } finally {
    await db.close();
    await rm(tmp, { recursive: true, force: true });
  }
});
