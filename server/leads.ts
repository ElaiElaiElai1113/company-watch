import type { PGlite } from "@electric-sql/pglite";
import { createHash } from "node:crypto";
import { link, paused } from "./references.ts";
import {
  evidenceSchema,
  fingerprint,
  dateAt,
  decide,
  policySchema,
  type Policy,
  type Receipt,
  type Review,
  type Decision,
} from "./screen.ts";
import { z } from "zod";
const short = z
  .string()
  .trim()
  .min(1)
  .max(220)
  .regex(/^[^\p{Cc}\p{Cf}]+$/u);
const day = z.union([z.iso.date(), z.iso.datetime({ offset: true })]);
const entry = z.object({
  company: short,
  title: short.optional(),
  kind: z.enum(["Company", "Vacancy", "Invitation", "News"]),
  url: link,
  published: day.nullish(),
});
export type Reference = z.infer<typeof entry> & {
  provider: "Manual" | "Jobicy";
  checked: string;
  group?: string;
  jobicyId?: number;
  expires?: string | null;
};
export type Lead = Reference & {
  id: string;
  version: number;
  note: string;
  dismissed: boolean;
  reviews?: Review[];
  decision?: Decision;
};
export function manual(input: unknown, blocks: string[]): Reference {
  const e = entry.parse(input);
  if (paused(e.url, blocks)) throw Error("Paused");
  return { ...e, provider: "Manual", checked: new Date().toISOString() };
}
const report = z.object({
  checked: day,
  failures: z.record(z.string(), z.unknown()),
  results: z.array(z.unknown()).max(2000),
});
const row = z.object({
  company: short,
  title: short,
  url: link,
  portal: short,
  posted_date: day.nullish(),
  jobicyId: z.int().positive().optional(),
  expires: z.iso.datetime({ offset: true }).nullish(),
  application_url: link.nullish(),
  apply_url: link.nullish(),
  canonical_url: link.nullish(),
  final_url: link.nullish(),
});
// Use provider IDs for matching without changing any existing lead ID or review digest.
export function listingKey(e: Reference) {
  return e.provider === "Jobicy"
    ? "jobicy:" +
        (e.jobicyId ?? new URL(e.url).pathname.match(/^\/jobs\/(\d+)/)?.[1])
    : identity(e);
}
function identity(e: Reference) {
  const u = new URL(e.url);
  for (const key of [...u.searchParams.keys()])
    if (/^utm_/i.test(key)) u.searchParams.delete(key);
  return createHash("sha256")
    .update(
      JSON.stringify([
        u.href,
        e.provider === "Manual" ? [e.company, e.kind, e.title] : null,
      ]),
    )
    .digest("hex");
}
// An observed deadline can tighten an existing reference, never reopen it.
// Read inside the transaction so imports completed during a search count too.
export async function reconcileDeadlines(
  db: PGlite,
  observations: Reference[],
) {
  const deadlines = new Map<string, string>();
  for (const item of observations) {
    const date = item.expires;
    if (!date || item.provider !== "Jobicy") continue;
    for (const key of [listingKey(item), identity(item)]) {
      const prior = deadlines.get(key);
      if (!prior || Date.parse(date) < Date.parse(prior))
        deadlines.set(key, date);
    }
  }
  if (!deadlines.size) return 0;
  return db.transaction(async (tx) => {
    const { rows } = await tx.query<{ id: string; ref: Reference }>(
      "SELECT id,ref FROM leads WHERE ref->>'provider'='Jobicy'",
    );
    let changed = 0;
    for (const { id, ref } of rows) {
      let expiry = ref.expires;
      for (const key of [listingKey(ref), identity(ref)]) {
        const value = deadlines.get(key);
        if (value && (!expiry || Date.parse(value) < Date.parse(expiry)))
          expiry = value;
      }
      if (expiry === ref.expires) continue;
      await tx.query(
        "UPDATE leads SET ref=jsonb_set(ref,'{expires}',to_jsonb($2::text)) WHERE id=$1",
        [id, expiry],
      );
      changed++;
    }
    return changed;
  });
}
export function preview(
  input: unknown,
  blocks: string[],
  known: string[] = [],
) {
  const r = report.parse(input),
    skips = { duplicate: 0, paused: 0, unsupported: 0, invalid: 0 };
  const rows: Reference[] = [],
    seen = new Set(known);
  const accepted = new Map<string, Reference>();
  for (const raw of r.results) {
    const parsed = row.safeParse(raw);
    if (!parsed.success) {
      skips.invalid++;
      continue;
    }
    const v = parsed.data;
    if (
      blocks.includes(v.portal.toLowerCase()) ||
      [
        v.url,
        v.application_url,
        v.apply_url,
        v.canonical_url,
        v.final_url,
      ].some((u) => u && paused(u, blocks))
    ) {
      skips.paused++;
      continue;
    }
    if (v.portal.toLowerCase() !== "jobicy") {
      skips.unsupported++;
      continue;
    }
    const u = new URL(v.url);
    const numbered = u.pathname.match(/^\/jobs\/(\d+)(?:-[^/]+)?\/?$/);
    if (
      u.hostname !== "jobicy.com" ||
      (numbered
        ? v.jobicyId !== undefined && String(v.jobicyId) !== numbered[1]
        : !v.jobicyId || !/^\/jobs\/[a-z][a-z0-9-]*\/?$/i.test(u.pathname))
    ) {
      skips.invalid++;
      continue;
    }
    const e: Reference = {
      company: v.company,
      title: v.title,
      kind: "Vacancy",
      provider: "Jobicy",
      url: v.url,
      published: v.posted_date,
      jobicyId: v.jobicyId,
      expires: v.expires,
      checked: r.checked,
    };
    const id = listingKey(e);
    if (seen.has(id) || seen.has(identity(e))) {
      const prior = accepted.get(id) ?? accepted.get(identity(e));
      if (
        prior &&
        e.expires &&
        (!prior.expires || Date.parse(e.expires) < Date.parse(prior.expires))
      )
        prior.expires = e.expires;
      skips.duplicate++;
      continue;
    }
    accepted.set(id, e);
    accepted.set(identity(e), e);
    seen.add(id);
    seen.add(identity(e));
    rows.push(e);
  }
  return {
    skips,
    rows,
    partial: Object.keys(r.failures).length > 0,
    checked: r.checked,
  };
}
export type Preview = ReturnType<typeof preview>;
export async function openLeads(db: PGlite) {
  await db.exec(
    "CREATE TABLE IF NOT EXISTS leads (n bigserial PRIMARY KEY, id text UNIQUE NOT NULL, ref jsonb NOT NULL, version int DEFAULT 1, note text DEFAULT '', dismissed bool DEFAULT false)",
  );
  await db.exec(
    "CREATE TABLE IF NOT EXISTS evidence_reviews(lead text references leads(id), revision int, review jsonb not null, primary key(lead,revision)); CREATE TABLE IF NOT EXISTS gate_required(required bool PRIMARY KEY CHECK(required))",
  );
  async function protect(gated: boolean) {
    if (gated)
      await db.exec(
        "INSERT INTO gate_required VALUES(true) ON CONFLICT DO NOTHING",
      );
    else if ((await db.query("SELECT required FROM gate_required")).rows.length)
      throw Error("Required private policy is missing");
  }
  async function review(raw: unknown, p: Policy, blocks: string[]) {
    if (
      (z.object({ profileRevision: z.int().optional() }).parse(raw)
        .profileRevision ?? 0) !== (p.guided?.revision ?? 0)
    )
      throw Error("Conflict");
    const { id, version, facts } = z
      .object({ id: z.string(), version: z.int(), facts: evidenceSchema })
      .parse(raw);
    if (facts.checked > dateAt(p.timeZone)) throw Error("Future review date");
    await db.transaction(async (tx) => {
      if (
        !(
          await tx.query(
            "UPDATE leads SET version=version+1 WHERE id=$1 AND version=$2",
            [id, version],
          )
        ).affectedRows
      )
        throw Error("Conflict");
      const revision = version + 1;
      const record: Review = {
        profileRevision: p.guided?.revision,
        facts,
        revision,
        recorded: new Date().toISOString(),
        digest: fingerprint(id, revision, facts, p, blocks),
      };
      await tx.query(
        "INSERT INTO evidence_reviews(lead,revision,review) VALUES($1,$2,$3)",
        [id, revision, record],
      );
    });
  }
  async function list() {
    return (
      await db.query<{ ref: Reference } & Omit<Lead, keyof Reference>>(
        "SELECT id,ref,version,note,dismissed,(SELECT jsonb_agg(review ORDER BY revision DESC) FROM evidence_reviews WHERE lead=leads.id) AS reviews FROM leads ORDER BY n DESC",
      )
    ).rows.map(({ ref, ...item }) => ({ ...ref, ...item }));
  }
  async function add(rows: Reference[]) {
    return db.transaction(async (tx) => {
      let count = 0;
      const known = new Set(
        (
          await tx.query<{ ref: Reference }>(
            "SELECT ref FROM leads WHERE ref->>'provider'='Jobicy'",
          )
        ).rows.map(({ ref }) => listingKey(ref)),
      );
      for (const e of rows) {
        if (
          e.provider === "Jobicy" &&
          (known.has(listingKey(e)) ||
            (e.expires && Date.parse(e.expires) <= Date.now()))
        )
          continue;
        known.add(listingKey(e));
        count +=
          (
            await tx.query(
              "INSERT INTO leads(id,ref) VALUES($1,$2) ON CONFLICT(id) DO NOTHING",
              [identity(e), e],
            )
          ).affectedRows ?? 0;
      }
      return count;
    });
  }
  async function edit(id: string, version: number, changes: unknown) {
    const { note, dismissed } = z
      .object({ note: z.string().max(1500), dismissed: z.boolean() })
      .parse(changes);
    const res = await db.query(
      "UPDATE leads SET note=$3,dismissed=$4,version=version+1 WHERE id=$1 AND version=$2",
      [id, version, note, dismissed],
    );
    if (!res.affectedRows) throw Error("Conflict");
  }
  return { list, add, edit, review, protect };
}
export async function action(
  store: Awaited<ReturnType<typeof openLeads>>,
  raw: unknown,
  blocks: string[],
  policy: Policy = policySchema.parse({}),
  receipts: Receipt[] = [],
) {
  await store.protect(!!policy.gate);
  const body = z
    .object({ op: z.string(), data: z.unknown().optional() })
    .parse(raw);
  let added = 0;
  switch (body.op) {
    case "review":
      await store.review(body.data, policy, blocks);
      break;
    case "list":
      break;
    case "manual":
      added = await store.add([manual(body.data, blocks)]);
      break;
    case "preview":
    case "commit": {
      // Commit the same sanitized snapshot shown in preview, with stable selection indices.
      const p = preview(body.data, blocks);
      const known = new Set(
        (await store.list()).flatMap((e) => [e.id, listingKey(e)]),
      );
      if (body.op === "preview")
        return {
          ...p,
          existing: p.rows.map(
            (e) => known.has(identity(e)) || known.has(listingKey(e)),
          ),
        };
      const { selected, group } = z
        .object({
          group: z.boolean().default(false),
          selected: z.array(z.int().nonnegative()).min(1).max(2000),
        })
        .parse(raw);
      if (selected.some((i) => !p.rows[i])) throw Error();
      const refs = selected.map((i) => p.rows[i]);
      if (group) {
        if (new Set(refs.map((e) => e.company)).size !== 1) throw Error();
        const key = createHash("sha256")
          .update(JSON.stringify(refs.map(identity).sort()))
          .digest("hex");
        for (const ref of refs) ref.group = key;
      }
      added = await store.add(refs);
      break;
    }
    case "edit": {
      const v = z.object({ id: z.string(), version: z.int() }).parse(body.data);
      await store.edit(v.id, v.version, body.data);
      break;
    }
    default:
      throw Error();
  }
  return {
    items: (await store.list()).map((l) => ({
      ...l,
      decision: decide(l, policy, blocks, receipts),
    })),
    added,
    policy,
  };
}
