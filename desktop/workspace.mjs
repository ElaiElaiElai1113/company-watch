import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import {
  cp,
  lstat,
  mkdtemp,
  readFile,
  readdir,
  realpath,
  rename,
  rm,
  writeFile,
} from "node:fs/promises";
import { basename, isAbsolute, join, relative, sep } from "node:path";
import lockfile from "proper-lockfile";

const marker = "backup-complete.json";
const pending = "restore-pending.json";
const partial = ".watch-partial-";

function inside(parent, child) {
  const part = relative(parent, child);
  return !isAbsolute(part) && part !== ".." && !part.startsWith(".." + sep);
}

async function local(path) {
  const dir = await realpath(path);
  const app = await realpath(".");
  if (
    !/^[A-Za-z]:\\/.test(dir) ||
    inside(app, dir) ||
    inside(dir, app) ||
    dir.split(sep).some((name) => name.startsWith(partial))
  )
    throw Error("Choose a private local folder outside the installation.");
  return dir;
}

async function regular(file) {
  const entry = await lstat(file);
  if (!entry.isFile() && !entry.isDirectory())
    throw Error("Remove links from the workspace before copying.");
  return true;
}

// Commit the names, file contents and empty directories. Hash one file at a
// time so that a large local database does not have to fit in memory.
async function snapshot(root) {
  if (
    !(await lstat(root)).isDirectory() ||
    !(await lstat(join(root, "config.json"))).isFile() ||
    !(await lstat(join(root, "pg", "PG_VERSION"))).isFile()
  )
    throw Error("Incomplete workspace");
  const hash = createHash("sha256");
  let count = 0;
  async function walk(dir) {
    for (const name of (await readdir(dir)).sort()) {
      const path = join(dir, name);
      const info = await lstat(path);
      if (!info.isFile() && !info.isDirectory()) throw Error("Unexpected link");
      hash.update(
        JSON.stringify([
          relative(root, path),
          info.isFile() ? info.size : null,
        ]),
      );
      if (info.isDirectory()) await walk(path);
      else {
        count++;
        for await (const chunk of createReadStream(path)) hash.update(chunk);
      }
    }
  }
  await walk(root);
  return { count, digest: hash.digest("hex") };
}

async function verify(folder, root) {
  const file = join(folder, marker);
  if (!(await lstat(file)).isFile()) throw Error("Missing completion record");
  const meta = JSON.parse(await readFile(file, "utf8"));
  const actual = await snapshot(root);
  if (
    meta.version !== 1 ||
    !isAbsolute(meta.original) ||
    new Date(meta.created).toISOString() !== meta.created ||
    actual.count !== meta.count ||
    actual.digest !== meta.digest
  )
    throw Error("Backup verification failed");
  return meta;
}

async function locked(dir, action) {
  const release = await lockfile.lock(dir, { stale: 30000 });
  try {
    return await action();
  } finally {
    await release();
  }
}

async function temporary(parent, action) {
  const temp = await mkdtemp(join(parent, partial));
  try {
    await action(temp);
  } finally {
    await rm(temp, { recursive: true, force: true });
  }
}

async function copy(source, restoring, backup) {
  const parent = await local(process.env.WATCH_DESTINATION);
  if (inside(backup || source, parent))
    throw Error("Choose a separate destination.");
  await locked(source, async () => {
    if ((await readdir(source)).includes(pending))
      throw Error("Recovery pending");
    const meta = restoring ? await verify(backup, source) : null;
    await temporary(parent, async (temp) => {
      // mkdtemp already created the parent. Give cp a new child on both
      // paths so errorOnExist remains strict even for the root directory.
      const target = join(temp, "Workspace");
      await cp(source, target, {
        recursive: true,
        force: false,
        errorOnExist: true,
        filter: (file) =>
          file.toLowerCase() !==
            join(source, "private-session.txt").toLowerCase() && regular(file),
      });
      if (restoring) {
        // Verify the staged bytes too, before publishing any restored home.
        const staged = await snapshot(target);
        if (staged.digest !== meta.digest) throw Error("Backup changed");
        await writeFile(join(target, pending), JSON.stringify(meta), {
          flag: "wx",
        });
      } else {
        const record = {
          version: 1,
          original: source,
          created: new Date().toISOString(),
          ...(await snapshot(target)),
        };
        await writeFile(join(temp, marker), JSON.stringify(record), {
          flag: "wx",
        });
      }
      const result = join(
        parent,
        (restoring ? "Restored " : "Backup ") + temp.slice(-6),
      );
      await rename(restoring ? target : temp, result);
      console.log(result);
    });
  });
}

// Never open the live original in PostgreSQL. Hold its normal writer lock
// while reading a disposable snapshot. Only the restored DB receives writes.
async function reconcile(home) {
  const original = await local(process.env.WATCH_DESTINATION);
  const { PGlite } = await import("@electric-sql/pglite");
  const { identity, recordStop, historyRows } =
    await import("../server/contacts.ts");
  await locked(home, () =>
    locked(original, async () => {
      const meta = JSON.parse(await readFile(join(home, pending), "utf8"));
      if (
        meta.original !== original ||
        (await readdir(original)).includes(pending)
      )
        throw Error("Wrong original");
      const config = await readFile(join(original, "config.json"), "utf8");
      if (config !== (await readFile(join(home, "config.json"), "utf8")))
        throw Error("Changed policy");
      const { contacts, screening } = JSON.parse(config.replace(/^\uFEFF/, ""));
      const external =
        contacts?.connected ||
        contacts?.checker ||
        screening?.gate ||
        (await readdir(original)).includes("contact-history.json")
          ? await historyRows(original)
          : [];
      if (contacts?.connected || contacts?.checker || screening?.gate) {
        if (
          !Buffer.from(
            await readFile(join(original, "contact-history.json")),
          ).equals(await readFile(join(home, "contact-history.json")))
        )
          throw Error("Refresh connected history");
      }
      await temporary(home, async (temp) => {
        for (const dir of [home, original]) {
          if (!(await lstat(join(dir, "pg", "PG_VERSION"))).isFile())
            throw Error("Missing database");
        }
        const pg = join(temp, "pg");
        await cp(join(original, "pg"), pg, {
          recursive: true,
          filter: regular,
        });
        const current = new PGlite(pg);
        let stops, reviews;
        try {
          stops = (await current.query("SELECT record FROM contact_stops"))
            .rows;
          reviews = (
            await current.query(
              "SELECT ref->>'company' AS company, review FROM contact_reviews JOIN leads ON leads.id=contact_reviews.lead",
            )
          ).rows;
        } finally {
          await current.close();
        }
        const restored = new PGlite(join(home, "pg"));
        try {
          await restored.transaction(async (tx) => {
            for (const item of [...external, ...stops.map((row) => row.record)])
              await recordStop(tx, item);
            const known = new Set(
              (
                await tx.query(
                  "SELECT review->>'digest' AS digest FROM contact_reviews",
                )
              ).rows.map((r) => r.digest),
            );
            // Hold even a changed route with no recorded interaction. This
            // preserves newer aliases, form-only and unaided requirements.
            for (const { company, review } of reviews)
              if (!known.has(review.digest))
                await recordStop(tx, {
                  ...identity(company, review.route),
                  status: "Unsure",
                  checked: review.route.checked,
                  reference: "Newer original route " + review.digest,
                });
          });
        } finally {
          await restored.close();
        }
      });
      await rm(join(home, pending));
      console.log("Reconciled");
    }),
  );
}

const home = await local(process.env.WATCH_HOME);
const action = process.argv[2];
if (action === "restore" || action === "preview") {
  const source = join(home, "Workspace");
  if (!(await lstat(source)).isDirectory()) throw Error("Invalid backup");
  if (action === "restore") await copy(source, true, home);
  else {
    const meta = await locked(source, () => verify(home, source));
    console.log(
      meta.created + " UTC, " + meta.count + " files, from " + meta.original,
    );
  }
} else if (action === "reconcile") {
  await reconcile(home);
} else if (action === "backup") {
  await copy(home, false);
} else if (action === "--desktop") {
  const files = await readdir(home);
  if (files.length && !files.includes("config.json"))
    throw Error("Missing config.json");
  process.env.WATCH_HOME = home;
  await import("../server/start.ts");
} else throw Error("Unknown desktop action");
