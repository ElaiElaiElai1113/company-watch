import { contactsSchema } from "./contacts.ts";
import { policySchema, receipts, configured, effective } from "./screen.ts";
import { action } from "./leads.ts";
import { randomUUID } from "node:crypto";
import { readFile, mkdir, readdir, writeFile, rename } from "node:fs/promises";
import { basename, dirname, join, resolve, extname } from "node:path";
import { createServer } from "node:http";
import type { Socket } from "node:net";
import lockfile from "proper-lockfile";
import { z } from "zod";
import { openStore } from "./store.ts";
import { openOllama } from "./ollama.ts";
import { requestFeed, webLink } from "./feed.ts";
import { brief } from "../src/model.ts";
const dir = resolve(process.env.WATCH_HOME || ".watch");
const text = z.string().trim().min(1);
const url = text.refine((s) => webLink(s).startsWith("https://"));
const schema = z.object({
  contacts: contactsSchema.prefault({}),
  screening: policySchema.prefault({}),
  paused: z.array(text).default([]),
  sources: z
    .array(z.object({ company: text, url }))
    .refine((a) => new Set(a.map((s) => s.url)).size === a.length),
  projects: z.array(
    z.object({
      name: text,
      proof: text,
      verification: text.optional(),
      terms: z.array(text).min(1),
      link: url.optional(),
    }),
  ),
});
await mkdir(dir, { recursive: true });
const parent = dirname(dir);
if (
  [dir, parent].some((p) => basename(p).startsWith(".watch-partial-")) ||
  (basename(dir).toLowerCase() === "workspace" &&
    (await readdir(parent)).includes("backup-complete.json"))
)
  throw Error("Restore the complete backup first.");
const recovering = (await readdir(dir)).includes("restore-pending.json");
const raw = await readFile(join(dir, "config.json"), "utf8").catch(
  async (err) => {
    if (err.code === "ENOENT") {
      if ((await readdir(dir)).length)
        throw Error(
          "Missing config.json in existing workspace. Restore your backup or choose a new empty folder.",
        );
      const empty = JSON.stringify({ sources: [], projects: [] });
      await writeFile(join(dir, "config.json"), empty, { flag: "wx" });
      return empty;
    }
    throw err;
  },
);
const config = schema.safeParse(JSON.parse(raw.replace(/^\uFEFF/, "")));
if (!config.success)
  throw Error(
    "Check config.json for blank fields, invalid HTTPS links or duplicate feeds.",
  );
const release = await lockfile.lock(dir, { stale: 30000 });
const secret = randomUUID();
const { sources, projects } = config.data;
const db = await openStore(
  sources,
  projects,
  join(dir, "pg"),
  openOllama(process.env.WATCH_OLLAMA_MODEL),
  config.data.paused.map((s) => s.toLowerCase()),
);
const unchanged = async () =>
  (await readFile(join(dir, "config.json"), "utf8")) === raw;
async function loadFeed(url: string) {
  if (!(await unchanged())) throw Error("Conflict");
  return requestFeed(url);
}
await db.leads.protect(!!config.data.screening.gate);
const policy = config.data.screening;
// Keep the profile snapshot stable from screening through each protected write.
let prior = Promise.resolve();
async function serialize<T>(job: () => Promise<T>) {
  const result = prior.then(job);
  prior = result.then(
    () => {},
    () => {},
  );
  return result;
}
const checker = config.data.contacts.checker ?? policy.gate;
const settings = {
  checker,
  connected: !!checker || config.data.contacts.connected,
};
await db.contacts.protect(settings);
const privateSecret = randomUUID();
if (!process.argv.includes("--check")) {
  const tmp = join(dir, randomUUID() + ".local.tmp");
  await writeFile(tmp, privateSecret, { flag: "wx", mode: 0o600 });
  await rename(tmp, join(dir, "private-session.txt"));
}
async function close() {
  await db.close();
  await release();
}
const desktop = process.argv.includes("--desktop");
const port = desktop ? 0 : Number(process.env.PORT || 4317);
let host = "127.0.0.1:" + port;
let origin = "http://" + host;
const mime: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript",
  ".mjs": "text/javascript",
  ".css": "text/css",
  ".woff2": "font/woff2",
  ".svg": "image/svg+xml",
};
if (process.argv.includes("--check")) {
  try {
    await db.scan(loadFeed);
    const data = await db.state();
    console.table(
      data.health.map((s) => ({
        company: s.company,
        result: s.paused ? "Paused" : s.error || "OK",
        attempts: s.attempts,
      })),
    );
    console.log(data.changes.length, "total revisions");
    if (data.health.some((h) => !h.paused && h.error)) process.exitCode = 1;
  } finally {
    await close();
  }
} else {
  const server = createServer(async (req, res) => {
    const path = req.url || "";
    res.setHeader("Cache-Control", "no-store");
    res.setHeader(
      "Content-Security-Policy",
      "default-src 'self'; frame-ancestors 'none'; object-src 'none'; base-uri 'none'",
    );
    const fail = (status: number) => {
      res.writeHead(status);
      res.end();
    };
    if (
      req.headers.host !== host ||
      (req.headers.origin && req.headers.origin !== origin)
    )
      return fail(403);
    try {
      if (
        req.method === "GET" &&
        (path === "/" || /^\/assets\/[\w.-]+\.(m?js|css|woff2|svg)$/.test(path))
      ) {
        const name = path === "/" ? "index.html" : path.slice(1);
        let body = await readFile(join("local-dist", name));
        if (path === "/")
          body = Buffer.from(
            body
              .toString()
              .replace(
                'data-mode="demo"',
                `data-mode="local" data-token="${secret}"`,
              ),
          );
        res.setHeader("Content-Type", mime[extname(name)]);
        res.end(body);
        return;
      }
      res.setHeader("Content-Type", "application/json");
      if (req.method === "GET" && path === "/api/saved") {
        const data = await db.state();
        res.end(
          JSON.stringify(
            data.changes
              .filter((c) => c.review === "saved")
              .map((c) => brief(c, projects)),
          ),
        );
        return;
      }
      if (req.method === "POST" && path === "/api/workspace") {
        if (
          req.headers["x-watch-action"] !== "1" ||
          req.headers["x-workspace"] !== secret
        )
          return fail(403);
        const chunks: Buffer[] = [];
        let n = 0;
        for await (const chunk of req) {
          n += chunk.length;
          if (n > 12_000_000) return fail(413);
          chunks.push(chunk);
        }
        try {
          const body = JSON.parse(
            new TextDecoder("utf-8", { fatal: true }).decode(
              Buffer.concat(chunks),
            ),
          );
          if (
            body?.op === "discover" ||
            body?.op === "commit" ||
            body?.op === "preview"
          ) {
            if (req.headers.origin !== origin && body.op === "discover")
              return fail(403);
            if (!(await unchanged())) return fail(409);
            if (body.op === "discover") {
              const result = await db.discover(
                config.data!.paused.map((s) => s.toLowerCase()),
                await db.leads.list(),
                body.data,
                unchanged,
              );
              res.end(JSON.stringify(result));
              return;
            }
          }
          await serialize(async () => {
            const unlocked =
              req.headers.origin === origin &&
              req.headers["x-private-session"] === privateSecret;
            if (!(await unchanged())) return fail(409);
            if (body?.op === "feed") {
              if (req.headers.origin !== origin) return fail(403);
              try {
                await db.editFeed(body.data);
              } catch (err) {
                if (err instanceof Error && err.message === "Duplicate")
                  return fail(422);
                throw err;
              }
              res.end(JSON.stringify(await db.state()));
              return;
            }
            if (body?.op === "clients") {
              if (!unlocked) return fail(401);
              if (recovering) return fail(423);
              res.end(JSON.stringify(await db.clients(body.data)));
              return;
            }
            if (body?.op === "profile") {
              if (req.headers.origin !== origin) return fail(403);
              if (!unlocked) return fail(401);
              const result =
                body.data === undefined
                  ? await db.profile.load()
                  : await db.profile.save(body.data, configured(policy));
              res.end(JSON.stringify(result));
              return;
            }
            const saved = await db.profile.load();
            const active = effective(policy, saved);
            if (body?.op === "contacts" || body?.op === "writing") {
              if (req.headers.origin !== origin) return fail(403);
              if (recovering) return fail(423);
              if (
                (settings.connected || body.op === "writing") &&
                req.headers["x-private-session"] !== privateSecret
              )
                return fail(401);
              const { operation, ...data } = body.data;
              const result = await (
                body.op === "writing" ? db.writing : db.contacts.action
              )(operation, data, {
                dir,
                policy: active,
                settings,
                blocks: config.data!.paused.map((s) => s.toLowerCase()),
              });
              res.end(JSON.stringify(result));
              return;
            }
            if (body?.op === "review" && active.guided && !unlocked)
              return fail(401);
            const result = await action(
              db.leads,
              body,
              config.data!.paused.map((s) => s.toLowerCase()),
              active,
              config.data!.screening.gate ? await receipts(dir) : [],
            );
            res.end(
              JSON.stringify(
                "policy" in result
                  ? {
                      ...result,
                      policy: unlocked ? active : policy,
                      profileRevision: saved.revision,
                      hasProfile: !!saved.version,
                    }
                  : result,
              ),
            );
          });
        } catch (e) {
          return fail(
            e instanceof Error && e.message === "Conflict" ? 409 : 400,
          );
        }
        return;
      }
      if (req.method === "POST") {
        if (req.headers["x-watch-action"] !== "1") return fail(403);
        const match = path.match(
          /^\/api\/review\/([a-f0-9]{64})\/(inbox|saved|dismissed)$/,
        );
        if (path === "/api/check") {
          if (!(await unchanged())) return fail(409);
          await db.scan(loadFeed);
        } else if (
          !match ||
          !(await db.review(
            match[1],
            match[2] as "inbox" | "saved" | "dismissed",
          ))
        )
          return fail(404);
      } else if (req.method !== "GET" || path !== "/api/state")
        return fail(404);
      res.end(JSON.stringify(await db.state()));
    } catch {
      fail(500);
    }
  });
  // A browser can open a speculative connection and never send a request.
  // Such sockets can outlive server.close()'s idle keep-alive cleanup.
  const unused = new Set<Socket>();
  server.on("connection", (socket) => {
    unused.add(socket);
    const forget = () => unused.delete(socket);
    socket.once("data", forget);
    socket.once("close", forget);
  });
  const stop = () => {
    if (!server.listening) return;
    server.close(() => void close());
    // Once any bytes arrive, let HTTP finish handling the request normally.
    for (const socket of unused) socket.destroy();
  };
  server.listen(port, "127.0.0.1", () => {
    if (desktop) {
      const address = server.address();
      if (!address || typeof address === "string") throw Error("No port");
      host = "127.0.0.1:" + address.port;
      origin = "http://" + host;
      // Only the parent launcher owns this pipe. Its exit also closes stdin.
      process.stdin.once("end", stop).resume();
    }
    console.log("Private workspace at", origin);
  });
  process.once("SIGINT", stop);
  process.once("SIGTERM", stop);
}
