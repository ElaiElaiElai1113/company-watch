import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { execFile } from "node:child_process";
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  realpathSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { setTimeout as pause } from "node:timers/promises";
import { promisify } from "node:util";
import { chromium } from "@playwright/test";
import { inquiry } from "../tests/inquiry.ts";

// Hosted Windows runners can supply an 8.3 TEMP path. PowerShell expands
// it on startup, so pass the same physical directory to the guard and cwd.
const dir = realpathSync.native(mkdtempSync(join(tmpdir(), "cw-test-")));
const app = join(dir, "App");
const home = join(dir, "Test data", "Workspace");
const copies = join(dir, "Copies");
const out = resolve("windows-build");
const setup = join(out, "CompanyWatchSetup.exe");
const [previous, expectedHash] = process.argv.slice(2);
const command = readFileSync("desktop/smoke.ps1", "utf8");
const run = async (action, source = "", installer = setup) =>
  (
    await promisify(execFile)(
      "powershell.exe",
      ["-NoProfile", "-NonInteractive", "-Sta", "-Command", command],
      {
        cwd: dir,
        windowsHide: true,
        timeout: 100000,
        env: {
          ...process.env,
          PILOT_SETUP: installer,
          PILOT_DIR: dir,
          PILOT_ACTION: action,
          PILOT_FROM: source,
          PILOT_IMAGE: join(out, "launcher.png"),
        },
      },
    )
  ).stdout;
const hash = (name) =>
  createHash("sha256").update(readFileSync(name)).digest("hex");
const code = (path) => hash(join(path, "private-session.txt"));
const ready = join(dir, "ready"),
  done = join(dir, "done");
let browser;
async function serve(first, stage) {
  const session = run(first ? "serve" : "close");
  try {
    while (!existsSync(ready))
      await Promise.race([
        pause(100),
        session.then(() => assert.fail("Early stop")),
      ]);
    const url = readFileSync(ready, "utf8");
    assert.match(url, /^http:\/\/127\.0\.0\.1:\d+$/);
    const page = await browser.newPage({
      viewport: { width: first ? 320 : 1280, height: 850 },
      reducedMotion: "reduce",
    });
    page.setDefaultTimeout(6000);
    const external = [];
    await page.route("**/*", (route) => {
      if (
        route
          .request()
          .url()
          .startsWith(url + "/")
      )
        return route.continue();
      external.push(route.request().url());
      return route.abort();
    });
    if (first || stage === "newer") {
      await page.goto(url);
      await inquiry(
        page,
        readFileSync(join(home, "private-session.txt"), "utf8").trim(),
        !first,
      );
      console.log(
        first
          ? "First manual inquiry saved with keyboard at 320px."
          : "Reopened reviewed unsent manual inquiry after restart.",
      );
      await page.reload();
    } else await page.goto(url);
    if (first) {
      assert.match(await run("backup", home), /Workspace busy/);
      assert.match(await run("--desktop", home), /Workspace busy/);
    }
    await page
      .getByText("Fictional Transit", { exact: true })
      .first()
      .waitFor();
    if (stage) {
      const headers = {
        origin: url,
        "x-watch-action": "1",
        "x-workspace": await page.locator("html").getAttribute("data-token"),
      };
      const post = (op, data) =>
        page.request.post(url + "/api/workspace", {
          headers,
          data: { op, data },
        });
      const [lead] = (await (await post("list")).json()).items;
      const query = {
        id: lead.id,
        leadVersion: lead.version,
        version: 1,
        operation: "load",
      };
      if (stage === "newer")
        Object.assign(query, {
          operation: "stop",
          stop: {
            status: "Opt-out",
            reference: "Synthetic refusal",
            checked: "2024-01-01",
            domain: "transit.example",
          },
        });
      const review = await post("contacts", query);
      if (stage === "held") {
        assert.equal(review.status(), 423);
        assert.equal((await post("writing", query)).status(), 423);
      } else {
        const decision = await review.json();
        assert.equal(decision.status, "Blocked");
        assert.match(decision.reasons.join(" "), /Opt-out/);
      }
    }
    assert.deepEqual(external, []);
    await page.close();
  } finally {
    writeFileSync(done, "");
    assert.match(await session, /Stopped/);
    rmSync(done);
    rmSync(ready);
  }
  assert.ok(!existsSync(home + ".lock"));
}
try {
  const manifest = JSON.parse(readFileSync(join(out, "manifest.json")));
  assert.equal(hash(setup), manifest.sha256);
  async function installCurrent() {
    await run("install");
    assert.ok(existsSync(join(dir, "Test.lnk")));
    for (const [file, expected] of manifest.files)
      assert.equal(hash(join(app, file)), expected);
    console.log(
      "Verified shortcut and",
      manifest.files.length,
      "payload digests.",
    );
  }
  async function installPrevious() {
    assert.match(expectedHash ?? "", /^[a-f0-9]{64}$/i);
    assert.equal(hash(previous), expectedHash.toLowerCase());
    assert.notEqual(hash(previous), manifest.sha256);
    await run("install", "", resolve(previous));
    assert.ok(existsSync(join(dir, "Test.lnk")));
    console.log("Installed previous pilot", expectedHash);
  }
  if (previous) await installPrevious();
  else await installCurrent();
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_BIN });
  await serve(true);
  const before = code(home);
  console.log(
    "Launcher, offline Chromium entry, busy launch and backup refusals, clean stop passed.",
  );
  assert.match(await run("backup", home), /Backup created/);
  assert.match(await run("--desktop", copies), /Missing config.json/);
  assert.ok(!existsSync(join(copies, "config.json")));
  const backup = join(
    copies,
    readdirSync(copies).find((name) => name.startsWith("Backup ")),
  );
  assert.ok(!existsSync(join(backup, "Workspace", "private-session.txt")));
  if (!previous) {
    await run("interrupt");
    assert.ok(!existsSync(app) && existsSync(app + ".previous"));
    console.log("Temporary file lock released before interrupted upgrade.");
  }
  await installCurrent();
  await serve(false, "newer");
  assert.notEqual(code(home), before);
  console.log(
    previous
      ? "Upgraded the previous pilot, reopened its draft and recorded a newer opt-out."
      : "Missing config guard, interrupted upgrade recovery, restart, session rotation and window close passed.",
  );
  // Roll the binaries back and restore their matching backup into a new
  // folder. The original still carries the opt-out added after the upgrade.
  if (previous) await installPrevious();
  const partial = join(copies, ".watch-partial-sample");
  renameSync(backup, partial);
  assert.match(await run("restore", partial), /Backup incomplete/);
  renameSync(partial, backup);
  for (const file of [
    join(backup, "backup-complete.json"),
    join(backup, "Workspace", "pg", "PG_VERSION"),
  ]) {
    renameSync(file, file + ".missing");
    assert.match(await run("restore", backup), /Backup incomplete/);
    renameSync(file + ".missing", file);
  }
  const config = join(backup, "Workspace", "config.json");
  const saved = readFileSync(config);
  writeFileSync(config, "{}");
  assert.match(await run("restore", backup), /Backup incomplete/);
  writeFileSync(config, saved);
  assert.match(await run("preview", backup), /Verified backup/);
  assert.deepEqual(readdirSync(copies), [backup.slice(copies.length + 1)]);
  console.log(
    "Interrupted, missing marker, missing database file and changed bytes refused. Verified preview made no copy.",
  );
  assert.match(await run("restore", backup), /Restored to a new folder/);
  const copy = join(
    copies,
    readdirSync(copies).find((name) => name.startsWith("Restored ")),
  );
  assert.notEqual(copy, home);
  assert.ok(!existsSync(join(copy, "private-session.txt")));
  writeFileSync(join(dir, "Test data", "last-folder.txt"), copy);
  await serve(false, "held");
  assert.match(await run("reconcile", copy), /Restrictions imported/);
  await serve(false, "reconciled");
  console.log(
    "Restored contact and drafting hold, then persistent opt-out imported from the newer original.",
  );
  assert.notEqual(code(home), code(copy));
  assert.ok(!existsSync(copy + ".lock"));
  const extra = join(app, "unexpected.txt");
  writeFileSync(extra, "keep");
  await assert.rejects(run("remove"), /extra file/);
  assert.equal(readFileSync(extra, "utf8"), "keep");
  rmSync(extra);
  await run("remove");
  assert.ok(!existsSync(app) && !existsSync(join(dir, "Test.lnk")));
  for (const path of [home, copy, join(backup, "Workspace")])
    assert.ok(existsSync(join(path, "pg", "PG_VERSION")));
  console.log(
    "Restore into new home, retained record, safe removal refusal and uninstall keeping all data passed.",
  );
} finally {
  await browser?.close();
  rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
}
