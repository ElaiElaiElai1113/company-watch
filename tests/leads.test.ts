import test from "node:test";
import assert from "node:assert/strict";
import { preview, manual } from "../server/leads.ts";
import { openStore } from "../server/store.ts";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
const one = {
  company: "Cedar Kite",
  title: "Designer",
  portal: "jobicy",
  url: "https://jobicy.com/jobs/123-design",
  body: "private raw text",
};
const report = {
  checked: "2026-01-05T10:00:00Z",
  failures: { other: "sensitive" },
  results: [
    one,
    one,
    { ...one, title: "Marketing", url: "https://jobicy.com/jobs/234-team" },
    { ...one, url: "https://jobicy.com.fake.org/jobs/345" },
    { ...one, portal: "paused" },
    { ...one, portal: "unsupported" },
  ],
};
test("report is loss-aware, bounded and drops untrusted contents", () => {
  const p = preview(report, ["paused"]);
  assert.deepEqual(p.skips, {
    duplicate: 1,
    paused: 1,
    unsupported: 1,
    invalid: 1,
  });
  assert.equal(p.partial, true);
  assert.equal(p.rows.length, 2);
  assert.doesNotMatch(JSON.stringify(p), /sensitive|private raw/);
  for (const checked of ["later", "2026-02-30", null])
    assert.throws(() => preview({ ...report, checked }, []));
  for (const url of [
    "javascript:abc",
    "http://example.org",
    "https://user@example.org",
    "https://127.0.0.1",
    "https://localhost",
  ])
    assert.throws(() => manual({ company: "Test", url, kind: "Company" }, []));
});
test("isolated blank home, concurrent replay, stale edit and restart", async () => {
  const dir = await mkdtemp(join(tmpdir(), "cw-"));
  let db = await openStore([], [], dir);
  try {
    const rows = preview(report, ["paused"]).rows;
    await Promise.all([db.leads.add(rows), db.leads.add(rows)]);
    const leads = await db.leads.list();
    assert.equal(leads.length, 2);
    const first = leads[0];
    await db.leads.edit(first.id, first.version, {
      note: "Check careers",
      dismissed: true,
    });
    await assert.rejects(
      db.leads.edit(first.id, first.version, {
        note: "Race",
        dismissed: false,
      }),
    );
    await db.close();
    db = await openStore([], [], dir);
    await db.leads.add(rows);
    const saved = (await db.leads.list()).find((l) => l.id === first.id)!;
    assert.equal(saved.note, "Check careers");
    assert.ok(saved.dismissed);
    assert.deepEqual((await db.state()).changes, []);
  } finally {
    await db.close();
    await rm(dir, { recursive: true, force: true });
  }
});
