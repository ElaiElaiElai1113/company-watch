import { readFile, mkdir } from "node:fs/promises";
import { join, resolve, extname } from "node:path";
import { createServer } from "node:http";
import lockfile from "proper-lockfile";
import { z } from "zod";
import { openStore } from "./store.ts";
import { webLink } from "./feed.ts";
import { brief } from "../src/model.ts";
const dir = resolve(process.env.WATCH_HOME || ".watch");
const text = z.string().trim().min(1);
const url = text.refine((s) => webLink(s).startsWith("https://"));
const schema = z.object({
  sources: z
    .array(z.object({ company: text, url }))
    .min(1)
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
const raw = await readFile(join(dir, "config.json"), "utf8").catch((err) => {
  if (err.code === "ENOENT" && !process.env.WATCH_HOME)
    return readFile("config.example.json", "utf8");
  throw err;
});
const config = schema.safeParse(JSON.parse(raw.replace(/^\uFEFF/, "")));
if (!config.success)
  throw Error(
    "Check config.json for blank fields, invalid HTTPS links or duplicate feeds.",
  );
const release = await lockfile.lock(dir, { stale: 30000 });
const { sources, projects } = config.data;
const db = await openStore(sources, projects, join(dir, "pg"));
async function close() {
  await db.close();
  await release();
}
const port = Number(process.env.PORT || 4317);
const host = "127.0.0.1:" + port;
const origin = "http://" + host;
const mime: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript",
  ".css": "text/css",
  ".woff2": "font/woff2",
  ".svg": "image/svg+xml",
};
if (process.argv.includes("--check")) {
  try {
    await db.scan();
    const data = await db.state();
    console.table(
      data.health.map((s) => ({
        company: s.company,
        result: s.error || "OK",
        attempts: s.attempts,
      })),
    );
    console.log(data.changes.length, "total revisions");
    if (data.health.some((h) => h.error)) process.exitCode = 1;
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
        (path === "/" || /^\/assets\/[\w.-]+\.(js|css|woff2|svg)$/.test(path))
      ) {
        const name = path === "/" ? "index.html" : path.slice(1);
        let body = await readFile(join("dist", name));
        if (path === "/")
          body = Buffer.from(
            body.toString().replace('data-mode="demo"', 'data-mode="local"'),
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
      if (req.method === "POST") {
        if (req.headers["x-watch-action"] !== "1") return fail(403);
        const match = path.match(
          /^\/api\/review\/([a-f0-9]{64})\/(inbox|saved|dismissed)$/,
        );
        if (path === "/api/check") await db.scan();
        else if (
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
  server.listen(port, "127.0.0.1", () =>
    console.log("Private workspace at", origin),
  );
  const stop = () => server.close(() => void close());
  process.once("SIGINT", stop);
  process.once("SIGTERM", stop);
}
