import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  copyFileSync,
  globSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, resolve } from "node:path";

assert.equal(process.platform, "win32");
assert.equal(process.arch, "x64");
assert.match(process.version, /^v24\./);
const out = resolve("windows-build");
mkdirSync(out, { recursive: true });
const work = mkdtempSync(join(out, "stage-"));
const root = join(work, "runtime");
const csc = join(
  process.env.SystemRoot,
  "Microsoft.NET",
  "Framework64",
  "v4.0.30319",
  "csc.exe",
);
const setup = join(out, "CompanyWatchSetup.exe");
const sha = (path) =>
  createHash("sha256").update(readFileSync(path)).digest("hex");
function build(file, name, ...extra) {
  execFileSync(
    csc,
    [
      "/nologo",
      "/target:winexe",
      "/platform:x64",
      "/out:" + file,
      ...extra,
      "desktop\\Guard.cs",
      "desktop\\" + name + ".cs",
    ],
    { stdio: "inherit" },
  );
}

function include(file, from = file) {
  assert.ok(lstatSync(from).isFile(), from);
  assert.doesNotMatch(
    file,
    /(?:^|[\\/])(?:test[s]?|private)(?:[\\/]|$)|\.local\.|\.env|\.map$/i,
  );
  const target = join(root, file);
  mkdirSync(dirname(target), { recursive: true });
  copyFileSync(from, target);
}

try {
  include("node.exe", process.execPath);
  // Upstream https://raw.githubusercontent.com/lddubeau/saxes/v6.0.0/LICENSE
  assert.equal(
    sha("desktop/saxes-LICENSE.txt"),
    "0fac2374380621b22e6b50451057721a9c52935b02d16d106a9f04897f061d0e",
  );
  include("node_modules/saxes/LICENSE", "desktop/saxes-LICENSE.txt");
  include("Node-LICENSE.txt", join(dirname(process.execPath), "LICENSE"));
  include("LICENSE");
  include("desktop/workspace.mjs");
  writeFileSync(join(root, "package.json"), '{"private":true,"type":"module"}');
  for (const name of [
    "clients",
    "contacts",
    "feed",
    "jobicy",
    "jobicyHttp",
    "leads",
    "ollama",
    "opportunity",
    "profile",
    "references",
    "screen",
    "start",
    "store",
    "writing",
  ])
    include("server/" + name + ".ts");
  for (const name of ["clients", "jobicy", "model", "professions", "profile"])
    include("src/" + name + ".ts");
  for (const name of ["Lucide", "Manrope", "PDF.js", "React", "Source-Serif"])
    include("local-dist/" + name + "-LICENSE.txt");
  include("local-dist/index.html");
  for (const file of globSync("local-dist/assets/*")) {
    assert.match(
      file,
      /[\\/](?:(?:index|workspace|pdf|pdf\.worker\.min)-[\w-]+\.(?:m?js|css)|(?:manrope|source-serif-4)-[\w-]+\.woff2)$/,
    );
    include(file);
  }

  const packages = {
    "@electric-sql/pglite": [
      "LICENSE",
      "dist/index.js",
      "dist/chunk-*.js",
      "dist/initdb.js",
      "dist/initdb.wasm",
      "dist/pglite.data",
      "dist/pglite.wasm",
      "dist/fs/nodefs.js",
    ],
    zod: [
      "LICENSE",
      "index.js",
      "v4/classic/*.js",
      "v4/core/*.js",
      "v4/locales/*.js",
    ],
    "proper-lockfile": ["LICENSE", "index.js", "lib/*.js"],
    "graceful-fs": ["LICENSE.md", "*.js"],
    retry: ["License", "index.js", "lib/*.js"],
    "signal-exit": ["LICENSE.txt", "index.js", "signals.js"],
    saxes: ["saxes.js"],
    xmlchars: [
      "LICENSE",
      "xml/1.0/ed5.js",
      "xml/1.1/ed2.js",
      "xmlns/1.0/ed3.js",
    ],
  };
  const deps = {};
  const locked = JSON.parse(readFileSync("package-lock.json")).packages;
  for (const [name, files] of Object.entries(packages)) {
    const prefix = "node_modules/" + name;
    const pkg = JSON.parse(readFileSync(prefix + "/package.json"));
    assert.equal(pkg.version, locked[prefix].version);
    deps[name] = pkg.version + " (" + pkg.license + ")";
    for (const pattern of ["package.json", ...files]) {
      const found = globSync(prefix + "/" + pattern);
      assert.ok(found.length, pattern);
      found.forEach((file) => include(file));
    }
  }
  build(
    join(root, "CompanyWatch.exe"),
    "Launcher",
    "/resource:docs\\first-inquiry.md,guide.txt",
  );
  const files = globSync("**/*", { cwd: root })
    .filter((name) => lstatSync(join(root, name)).isFile())
    .sort()
    .map((name) => [name, sha(join(root, name))]);
  execFileSync(
    "powershell.exe",
    [
      "-NoProfile",
      "-NonInteractive",
      "-Command",
      "$ErrorActionPreference='Stop'; Add-Type -AssemblyName System.IO.Compression.FileSystem; " +
        "[IO.Compression.ZipFile]::CreateFromDirectory((Resolve-Path runtime).Path,(Join-Path $PWD payload.zip))",
    ],
    { cwd: work, stdio: "inherit" },
  );
  build(
    setup,
    "Setup",
    "/r:System.IO.Compression.dll",
    "/r:System.IO.Compression.FileSystem.dll",
    "/resource:" + join(work, "payload.zip") + ",payload",
  );
  const result = {
    node: process.version,
    deps,
    files: files.length,
    sha256: sha(setup),
  };
  writeFileSync(
    join(out, "manifest.json"),
    JSON.stringify({ ...result, files }, null, 2),
  );
  console.log(result);
} finally {
  rmSync(work, { recursive: true, force: true });
}
