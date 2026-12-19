import {
  cp,
  lstat,
  mkdtemp,
  readdir,
  realpath,
  rename,
  rm,
} from "node:fs/promises";
import { isAbsolute, join, relative, sep } from "node:path";
import lockfile from "proper-lockfile";

function inside(parent, child) {
  const part = relative(parent, child);
  return !isAbsolute(part) && part !== ".." && !part.startsWith(".." + sep);
}

async function local(path) {
  const dir = await realpath(path);
  const app = await realpath(".");
  if (!/^[A-Za-z]:\\/.test(dir) || inside(app, dir) || inside(dir, app))
    throw Error("Choose a private local folder outside the installation.");
  return dir;
}

// Use the server's writer lock, including when another launcher is running.
async function copy(source, restoring) {
  const parent = await local(process.env.WATCH_DESTINATION);
  if (inside(source, parent)) throw Error("Choose a separate destination.");
  const release = await lockfile.lock(source, { stale: 30000 });
  try {
    if (!(await lstat(join(source, "config.json"))).isFile())
      throw Error("Missing config.json");
    const temp = await mkdtemp(join(parent, ".watch-partial-"));
    const result = join(
      parent,
      (restoring ? "Restored " : "Backup ") + temp.slice(-6),
    );
    try {
      await cp(source, restoring ? temp : join(temp, "Workspace"), {
        recursive: true,
        force: false,
        errorOnExist: true,
        async filter(file) {
          if (file === join(source, "private-session.txt")) return false;
          const entry = await lstat(file);
          if (!entry.isFile() && !entry.isDirectory())
            throw Error("Remove links from the workspace before copying.");
          return true;
        },
      });
      await rename(temp, result);
      console.log(result);
    } catch (error) {
      await rm(temp, { recursive: true, force: true });
      throw error;
    }
  } finally {
    await release();
  }
}

const home = await local(process.env.WATCH_HOME);
const action = process.argv[2];
if (action === "restore") {
  await copy(await local(join(home, "Workspace")), true);
} else if (action === "backup") {
  await copy(home, false);
} else if (action === "--desktop") {
  const files = await readdir(home);
  if (files.length && !files.includes("config.json"))
    throw Error("Missing config.json");
  process.env.WATCH_HOME = home;
  await import("../server/start.ts");
} else throw Error("Unknown desktop action");
