import type { PGlite } from "@electric-sql/pglite";
import { z } from "zod";
import { link, paused } from "./references.ts";
import {
  events,
  lanes,
  routes,
  requests,
  services,
  signal,
  clientRank,
  buyerKey,
  newProspects,
} from "../src/clients.ts";
import { matches, type State } from "../src/model.ts";

const note = z
  .string()
  .trim()
  .max(900)
  .regex(/^[^\p{Cc}\p{Cf}]*$/u);
const label = note.min(1).max(120);
const candidate = z.strictObject({
  company: label,
  url: link,
  source: label,
  lane: z.enum(lanes),
  need: note.min(1),
  published: z.iso
    .datetime({ offset: true })
    .refine((s) => Date.parse(s) <= Date.now())
    .or(z.literal(""))
    .default(""),
  referrer: note.default(""),
  sample: note.default(""),
  budget: note.default(""),
  deadline: note.default(""),
  fit: note.default(""),
  request: z.enum(requests).default("Unknown"),
});
const record = candidate
  .extend({
    revision: z.int().nonnegative().default(0),
    service: z.enum(services).default("Unmatched"),
    route: z.enum(routes).default("Unchecked"),
    owner: note.default(""),
    permission: note.default(""),
    channel: note.default(""),
    next: note.default(""),
    notes: note.default(""),
    events: z
      .array(z.enum(events))
      .max(events.length)
      .refine((v) => new Set(v).size === v.length)
      .default([]),
    paid: z
      .string()
      .regex(/^(0|[1-9]\d{0,7})(\.\d{1,2})?$/)
      .default("0"),
    closed: z.boolean().default(false),
    draft: z
      .string()
      .max(3000)
      .regex(/^[^\p{Cf}\x00]*$/u)
      .default(""),
  })
  .refine((c) => c.lane !== "Referral" || !!c.referrer)
  .refine(
    (c) =>
      c.route === "Unchecked" ||
      c.route === "Blocked" ||
      !!(c.permission && c.owner && c.channel),
  );
export type Client = z.infer<typeof record>;
const preview = z.object({
  format: z.literal("client-research/1"),
  items: z.array(candidate).max(200),
});
export async function openClients(
  db: PGlite,
  state: () => Promise<State>,
  blocks: string[],
) {
  await db.exec(
    "CREATE TABLE IF NOT EXISTS client_research (identity text PRIMARY KEY, url text UNIQUE NOT NULL, data jsonb NOT NULL)",
  );
  const domains = blocks.includes("jobicy")
    ? [...blocks, "jobicy.com"]
    : blocks;
  const checked = (data: unknown) => {
    const c = record.parse(data);
    if (!buyerKey(c.company) || paused(c.url, domains)) throw Error("Source");
    const u = new URL(c.url);
    u.hash = "";
    c.url = u.href;
    return c;
  };
  const list = async () =>
    (
      await db.query<{ data: Client }>(
        "SELECT data FROM client_research ORDER BY identity",
      )
    ).rows.map((r) => r.data);
  return async (input?: unknown) => {
    if (input !== undefined) {
      const action = z
        .union([z.strictObject({ preview }), z.strictObject({ save: record })])
        .parse(input);
      if ("preview" in action)
        return newProspects(action.preview.items.map(checked), await list());
      const c = checked(action.save);
      const revision = c.revision++;
      const result = await db.query(
        revision === 0
          ? "INSERT INTO client_research VALUES ($1,$2,$3) ON CONFLICT DO NOTHING"
          : "UPDATE client_research SET data=$3 WHERE identity=$1 AND url=$2 AND (data->>'revision')::int=$4",
        [
          buyerKey(c.company),
          c.url,
          JSON.stringify(c),
          ...(revision ? [revision] : []),
        ],
      );
      if (!result.affectedRows) throw Error("Conflict");
    }
    const items = await list();
    const { changes, health, projects } = await state();
    const seen = new Set(items.map((c) => c.url));
    const suggestions: Client[] = [];
    const revisions = new Set<string>();
    for (const change of changes) {
      const e = change.entry;
      // Revisions arrive newest first, including later dismissals and changed links.
      const id = JSON.stringify([change.source, e.key]);
      if (revisions.has(id)) continue;
      revisions.add(id);
      if (seen.has(e.url)) continue;
      seen.add(e.url);
      if (
        change.review === "dismissed" ||
        health.some((h) => h.url === change.source && h.paused)
      )
        continue;
      const need = (e.title + " " + e.summary)
        .replace(/\s+/g, " ")
        .slice(0, 900);
      const lane = signal(need);
      if (!lane) continue;
      const sample = matches(e, projects)[0]?.name || "";
      const candidate = {
        company: change.company,
        url: e.url,
        source: "Feed",
        need,
        lane,
        sample,
        published: e.published || "",
      };
      const result = record.safeParse(candidate);
      if (!result.success || paused(e.url, domains)) continue;
      suggestions.push(result.data);
    }
    const now = Date.now();
    suggestions.sort(
      (a, b) => clientRank(b, now).score - clientRank(a, now).score,
    );
    const fresh = newProspects(suggestions, items);
    return {
      items,
      suggestions: fresh.slice(0, 100),
      found: fresh.length,
      projects: projects.map(({ name, terms }) => ({ name, terms })),
    };
  };
}
