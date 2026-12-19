import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { request } from "node:http";
import { connect } from "node:net";
import { cp, mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { PGlite } from "@electric-sql/pglite";
import { openStore } from "../server/store.ts";
import { brief } from "../src/model.ts";

test("shutdown releases a browser preconnection while an active save drains", async () => {
  const home = await mkdtemp(join(tmpdir(), "watch-stop-"));
  const child = spawn(process.execPath, ["server/start.ts", "--desktop"], {
    env: { ...process.env, WATCH_HOME: home, WATCH_OLLAMA_MODEL: "" },
    stdio: ["pipe", "pipe", "inherit"],
  });
  const ended = once(child, "exit");
  const signal = AbortSignal.timeout(15000);
  try {
    const [line] = await Promise.race([
      once(child.stdout, "data", { signal }),
      ended.then(() => {
        throw Error("Server stopped before listening");
      }),
    ]);
    const origin = String(line).trim().split(" ").pop()!;
    const html = await (await fetch(origin, { signal })).text();
    const token = html.match(/data-token="([^"]+)"/)?.[1];
    assert.ok(token);
    const idle = connect(Number(new URL(origin).port), "127.0.0.1");
    try {
      await once(idle, "connect", { signal });
      const body = JSON.stringify({
        op: "manual",
        data: {
          company: "Harbor",
          url: "https://harbor.example/jobs",
          kind: "Company",
        },
      });
      const save = request(origin + "/api/workspace", {
        method: "POST",
        signal,
        agent: false,
        headers: {
          origin,
          "x-watch-action": "1",
          "x-workspace": token,
          "Content-Length": Buffer.byteLength(body),
          Expect: "100-continue",
        },
      });
      const accepted = once(save, "continue", { signal });
      save.flushHeaders();
      await accepted;
      // Wait for shutdown to begin before finishing the request body.
      const closed = once(idle, "close", { signal: AbortSignal.timeout(3000) });
      const stopped = once(child, "close", { signal });
      child.stdin.end();
      try {
        await closed;
        const response = once(save, "response", { signal });
        save.end(body);
        const [res] = await response;
        assert.equal(res.statusCode, 200);
        let json = "";
        for await (const chunk of res) json += chunk;
        assert.equal(JSON.parse(json).added, 1);
        assert.equal((await stopped)[0], 0);
      } finally {
        save.destroy();
      }
    } finally {
      idle.destroy();
    }
    await assert.rejects(readdir(home + ".lock"), { code: "ENOENT" });
    const reopened = await openStore([], [], join(home, "pg"));
    try {
      assert.deepEqual(
        (await reopened.leads.list()).map((lead) => lead.company),
        ["Harbor"],
      );
    } finally {
      await reopened.close();
    }
  } finally {
    if (child.exitCode === null) child.kill("SIGKILL");
    await ended;
    await rm(home, { recursive: true, force: true });
    await rm(home + ".lock", { recursive: true, force: true });
  }
});

test("feed-only migration, v1 golden brief and stopped-directory rollback", async () => {
  const saved = JSON.parse(
    await readFile("tests/fixtures/company-watch-v1.json", "utf8"),
  );
  const source = { company: saved.company, url: saved.source };
  const tmp = await mkdtemp(join(tmpdir(), "watch-upgrade-"));
  const dir = join(tmp, "home");
  const backup = join(tmp, "backup");
  try {
    const old = new PGlite(dir);
    try {
      // Feed-only schema predates the local employer list.
      await old.exec(`
        CREATE TABLE sources (url text PRIMARY KEY, company text NOT NULL);
        CREATE TABLE checks (n bigserial PRIMARY KEY, source text REFERENCES sources, checked timestamptz DEFAULT now(), attempts int, error text);
        CREATE TABLE revisions (n bigserial PRIMARY KEY, id text UNIQUE NOT NULL, source text REFERENCES sources, item text, entry jsonb, previous jsonb, seen timestamptz DEFAULT now(), review text DEFAULT 'inbox' CHECK(review IN ('inbox','saved','dismissed')));
      `);
      await old.query("INSERT INTO sources VALUES ($1,$2)", [
        saved.source,
        saved.company,
      ]);
      await old.query(
        "INSERT INTO revisions(id,source,item,entry,seen,review) VALUES ($1,$2,$3,$4,$5,$6)",
        [
          saved.id,
          saved.source,
          "sample",
          JSON.stringify(saved.entry),
          saved.seen,
          saved.review,
        ],
      );
    } finally {
      await old.close();
    }
    await cp(dir, backup, { recursive: true });
    const current = await openStore([source], saved.matches, dir);
    try {
      assert.deepEqual(await current.leads.list(), []);
      const state = await current.state();
      assert.equal(state.changes.length, 1);
      assert.deepEqual(
        { ...brief(state.changes[0], state.projects), demo: false },
        saved,
      );
      await current.review(saved.id, "dismissed");
    } finally {
      await current.close();
    }
    const restored = join(tmp, "restored");
    await cp(backup, restored, { recursive: true });
    const reopened = new PGlite(restored);
    try {
      assert.deepEqual(
        (
          await reopened.query(
            "SELECT id,review,to_regclass('leads') AS leads FROM revisions",
          )
        ).rows,
        [{ id: saved.id, review: "saved", leads: null }],
      );
    } finally {
      await reopened.close();
    }
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
});

test("each launcher command has a distinct keyboard shortcut", async () => {
  const launcher = await readFile("desktop/Launcher.cs", "utf8");
  const buttons = [...launcher.matchAll(/Action\("\w+", "([^"]+)"/g)];
  assert.ok(buttons.length >= 9);
  const keys = new Set<string>();
  for (const [, title] of buttons) {
    const key = title.match(/&([a-z])/i)?.[1]?.toLowerCase();
    assert.ok(key, title);
    assert.ok(!keys.has(key), "Duplicate shortcut on " + title);
    keys.add(key);
  }
});

const notices = ["Lucide", "Manrope", "React", "Source-Serif"].map(
  (name) => name + "-LICENSE.txt",
);
test("bundled client notices match the locked libraries and fonts", async () => {
  const text = async (file: string) =>
    (await readFile(file, "utf8")).replace(/\s+/g, " ").trim();
  for (const [name, packages] of Object.entries({
    Lucide: ["lucide-react"],
    Manrope: ["@fontsource-variable/manrope"],
    React: ["react", "react-dom", "scheduler"],
    "Source-Serif": ["@fontsource-variable/source-serif-4"],
    "PDF.js": ["pdfjs-dist"],
  })) {
    const dirs = name === "PDF.js" ? ["local-dist"] : ["dist", "local-dist"];
    for (const dir of dirs) {
      const bundled = await text(join(dir, name + "-LICENSE.txt"));
      for (const pkg of packages)
        assert.equal(
          bundled,
          await text(join("node_modules", pkg, "LICENSE")),
          pkg,
        );
    }
  }
});
const forbidden =
  /\/api\/|X-Watch-Action|X-Workspace|private-session|WATCH_HOME|gate-results|route-results|contact-history|local-dist|jobicy|pdf\.worker|Unlock profile|Résumé file|mailto:|[\w.-]+@[\w.-]+\.\w+|[A-Z]:[\\/]Users|\/home\/|BEGIN [^\n]*PRIVATE KEY/i;

test("static demo contains only expected assets and no private client or destinations", async () => {
  const files = await readdir("dist", { recursive: true, withFileTypes: true });
  assert.deepEqual(
    (await readdir("dist")).sort(),
    ["assets", "index.html", "sample.html", ...notices].sort(),
  );
  for (const file of files) {
    const path = join(file.parentPath, file.name);
    if (file.isDirectory()) {
      assert.equal(path, join("dist", "assets"));
      continue;
    }
    assert.ok(file.isFile(), path);
    const data = await readFile(path);
    const font =
      /^((manrope|source-serif-4)-[a-z-]+-wght-normal)-[\w-]+\.woff2$/.exec(
        file.name,
      );
    if (font) {
      const original = join(
        "node_modules/@fontsource-variable",
        font[2],
        "files",
        font[1] + ".woff2",
      );
      assert.ok(data.equals(await readFile(original)), path);
    } else if (notices.includes(file.name) || file.name === "sample.html") {
      assert.ok(data.equals(await readFile(join("public", file.name))), path);
    } else if (file.name !== "index.html") {
      assert.match(file.name, /^index-[\w-]+\.(js|css)$/);
    }
    if (!font && !notices.includes(file.name)) {
      const text = data.toString("utf8");
      assert.doesNotMatch(text, /Ollama|Optional local rewrite|11434/i);
      assert.ok(!forbidden.test(text), path);
      for (const [url] of text.matchAll(/https?:\/\/[a-z0-9.-]+/gi))
        assert.ok(
          ["https://react.dev", "http://www.w3.org"].includes(url),
          path,
        );
    }
  }
  const html = (await readFile("dist/index.html", "utf8")).replaceAll(
    "&#39;",
    "'",
  );
  assert.match(html, /connect-src 'none'; form-action 'none'/);
  assert.doesNotMatch(
    await readFile("local-dist/index.html", "utf8"),
    /connect-src/,
  );
});

test("published screenshots contain only pixels and PNG structure", async () => {
  for (const file of await readdir("docs")) {
    if (!file.endsWith(".png")) continue;
    const png = await readFile(join("docs", file));
    assert.equal(png.subarray(0, 8).toString("hex"), "89504e470d0a1a0a");
    let end = 8;
    while (end < png.length) {
      const kind = png.toString("ascii", end + 4, end + 8);
      assert.ok(["IHDR", "IDAT", "IEND"].includes(kind), file + " " + kind);
      end += 12 + png.readUInt32BE(end);
      if (kind === "IEND") break;
    }
    assert.equal(end, png.length);
  }
});
