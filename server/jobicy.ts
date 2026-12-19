import { setTimeout as sleep } from "node:timers/promises";
import type { PGlite } from "@electric-sql/pglite";
import { z } from "zod";
import { jobSearch } from "../src/jobicy.ts";
import {
  preview,
  listingKey,
  reconcileDeadlines,
  type Reference,
} from "./leads.ts";
import { paused } from "./references.ts";
import { getPage } from "./jobicyHttp.ts";

const slug = z
  .string()
  .trim()
  .max(70)
  .regex(/^(?:[a-z0-9-]+(?:,[a-z0-9-]+)*)?$/);
const filters = z.strictObject({
  industry: slug,
  geo: slug,
  tag: z
    .string()
    .trim()
    .max(140)
    .refine(
      (s) =>
        !s ||
        s
          .split(",")
          .every(
            (t) => t.trim().length >= 2 && /^[\p{L}\p{N} .#+-]+$/u.test(t),
          ),
    ),
});
const page = z
  .object({
    success: z.literal(true),
    jobs: z.array(z.unknown()).max(100),
    jobCount: z.int(),
    hasMore: z.boolean(),
    nextCursor: z.string().min(1).max(4096).nullable(),
  })
  .refine((v) => v.jobCount === v.jobs.length && v.hasMore === !!v.nextCursor);
const job = z.object({
  id: z.int().positive(),
  companyName: z.string(),
  jobTitle: z.string(),
  url: z.string(),
  pubDate: z.iso.datetime({ offset: true }),
  expiryDate: z.iso.datetime({ offset: true }).nullish(),
});
const hour = 3600_000;
function retryTime(value: string | undefined, now: number) {
  if (!value) return 0;
  const ms = /^\d+$/.test(value)
    ? now + Number(value) * 1000
    : Date.parse(value);
  return Number.isNaN(ms) ? 0 : Math.min(ms, 8.64e15);
}

export type Health = {
  attempt?: number;
  success?: number;
  until: number;
  pages: number;
  message: string;
};
export type Discovery = {
  health: Health;
  paused: boolean;
  report?: ReturnType<typeof preview> & { existing: boolean[] };
};

export async function openDiscovery(
  db: PGlite,
  io = {
    get: getPage,
    now: Date.now,
    wait: async () => {
      await sleep(1000);
    },
  },
) {
  await db.exec(
    "CREATE TABLE IF NOT EXISTS jobicy_health(singleton boolean primary key check(singleton), state jsonb not null)",
  );
  async function read(): Promise<Health> {
    return (
      (await db.query<{ state: Health }>("SELECT state FROM jobicy_health"))
        .rows[0]?.state ?? { until: 0, pages: 0, message: "No searches yet." }
    );
  }
  async function save(state: Health) {
    await db.query(
      "INSERT INTO jobicy_health VALUES(true,$1) ON CONFLICT(singleton) DO UPDATE SET state=excluded.state",
      [state],
    );
  }
  let busy = false;
  return async function discover(
    blocks: string[],
    known: Reference[],
    data?: unknown,
    unchanged = async () => true,
  ): Promise<Discovery> {
    const blocked =
      blocks.includes("jobicy") || paused("https://jobicy.com", blocks);
    const last = await read();
    if (blocked || data === undefined || busy || last.until > io.now())
      return { health: last, paused: blocked };
    const url = jobSearch(filters.parse(data));
    busy = true;
    try {
      const attempt = io.now();
      const health: Health = {
        attempt,
        until: attempt + hour,
        success: last.success,
        pages: 0,
        message: "Search started. If interrupted, retry after the cooldown.",
      };
      // Persist before making a request so a restart cannot erase a running pass.
      await save(health);
      const results: unknown[] = [];
      const cursors = new Set<string>();
      const ids = new Set<number>();
      let complete = false;
      for (let i = 0; i < 3; i++) {
        if (i) await io.wait();
        if (!(await unchanged())) {
          health.message = "Settings changed. Restart the workspace.";
          break;
        }
        let reply;
        try {
          reply = await io.get(new URL(url));
        } catch {
          health.message =
            "Connection failed or timed out. Check your network before retrying.";
          break;
        }
        if (reply.status !== 200) {
          health.until = Math.max(
            health.until,
            retryTime(reply.retryAfter, io.now()),
          );
          health.message =
            reply.status === 429
              ? "Jobicy rate limit reached. Wait before trying again."
              : reply.status === 400
                ? i
                  ? "Cursor rejected. The next search starts from page one."
                  : "Check your filters before trying again."
                : [401, 403].includes(reply.status)
                  ? "Access denied. Check Jobicy’s terms before retrying."
                  : "Jobicy unavailable. Try again later.";
          break;
        }
        const parsed = page.safeParse(reply.body);
        if (!parsed.success) {
          health.message =
            "Unexpected Jobicy response. Check the source format before retrying.";
          break;
        }
        const { jobs, nextCursor } = parsed.data;
        let fresh = 0;
        for (const row of jobs) {
          const parsedJob = job.safeParse(row);
          if (!parsedJob.success) {
            results.push(null);
            continue;
          }
          const j = parsedJob.data;
          if (!ids.has(j.id)) fresh++;
          ids.add(j.id);
          results.push({
            portal: "Jobicy",
            jobicyId: j.id,
            company: j.companyName,
            title: j.jobTitle,
            url: j.url,
            posted_date: j.pubDate,
            expires: j.expiryDate,
          });
        }
        health.pages++;
        if (
          (jobs.length && !fresh) ||
          (nextCursor && (!jobs.length || cursors.has(nextCursor)))
        ) {
          health.message = "Repeated or incomplete page. Try again later.";
          break;
        }
        if (nextCursor === null) {
          complete = true;
          health.message =
            jobs.length || results.length
              ? "Search complete."
              : "No results. Try broader filters.";
          break;
        }
        cursors.add(nextCursor);
        url.searchParams.set("cursor", nextCursor);
        health.message =
          "Page limit reached. Narrow your filters for more coverage.";
      }
      const snapshot = preview(
        {
          checked: new Date(attempt).toISOString(),
          results,
          failures: complete ? {} : { incomplete: true },
        },
        blocks,
      );
      if (snapshot.skips.invalid) {
        snapshot.partial = true;
        health.message = "Some listings were invalid. Check the source format.";
      }
      // Validate source identity before applying any deadline, including those
      // on listings we must remove from this preview.
      const updates = await reconcileDeadlines(db, snapshot.rows);
      const count = snapshot.rows.length;
      snapshot.rows = snapshot.rows.filter(
        (e) => !e.expires || Date.parse(e.expires) > io.now(),
      );
      const expired = count - snapshot.rows.length;
      if (expired)
        health.message += " Expired listings skipped: " + expired + ".";
      if (updates)
        health.message += " Saved deadlines updated: " + updates + ".";
      if (!snapshot.partial) health.success = io.now();
      await save(health);
      const saved = new Set(known.map(listingKey));
      return {
        health,
        paused: false,
        report: {
          ...snapshot,
          existing: snapshot.rows.map((r) => saved.has(listingKey(r))),
        },
      };
    } finally {
      busy = false;
    }
  };
}
