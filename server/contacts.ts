import type { PGlite, Transaction } from "@electric-sql/pglite";
import { z } from "zod";
import { open } from "node:fs/promises";
import { join } from "node:path";
import type { Lead, Reference } from "./leads.ts";
import { dateAt, decide, hash, receipts, type Policy } from "./screen.ts";
import { link, paused } from "./references.ts";

const text = z
  .string()
  .trim()
  .max(900)
  .regex(/^[^\p{Cc}\p{Cf}]+$/u);
const name = text.max(220);
const domain = z
  .string()
  .trim()
  .toLowerCase()
  .refine(
    (v) =>
      link.safeParse("https://" + v).success &&
      new URL("https://" + v).hostname === v,
  );
const email = z
  .email()
  .max(254)
  .refine((v) => domain.safeParse(v.split("@")[1]).success);
const aliases = z.array(name).max(20).default([]);
export const contactsSchema = z.strictObject({
  connected: z.boolean().default(false),
  checker: name.optional(),
});
export type Settings = z.infer<typeof contactsSchema>;
const stopSchema = z.strictObject({
  company: name,
  aliases,
  domain: domain.optional(),
  email: email.optional(),
  status: z.enum([
    "Sent",
    "Applied",
    "Reply",
    "Bounced",
    "Opt-out",
    "Unsure",
    "Pending",
    "Excluded",
  ]),
  reference: text,
  checked: z.iso.date(),
});
export type Stop = z.infer<typeof stopSchema>;
const routeSchema = z.strictObject({
  aliases,
  domain,
  channel: z.enum(["Email", "Form"]),
  destination: email.or(link),
  published: text.or(link),
  subject: text.or(z.literal("")).default(""),
  source: link,
  second: link.or(z.literal("")).default(""),
  instructions: text,
  writing: z.enum(["Unknown", "Unaided", "Manual", "Assistance permitted"]),
  purpose: z.enum([
    "Unknown",
    "Applications",
    "Introductions",
    "Form only",
    "Not invited",
  ]),
  history: z.enum(["Unsure", "Yes", "No previous contact"]),
  reviewer: name,
  reference: text,
  checked: z.iso.date(),
  verified: z.boolean(),
  independent: z.boolean().default(false),
});
export type Route = z.infer<typeof routeSchema>;
type Review = {
  route: Route;
  version: number;
  digest: string;
  evidence: string;
  recorded: string;
};
const outreachSchema = z.strictObject({
  company: name,
  to: email,
  subject: text,
  source: link,
  second: link,
  grade: z.enum(["A+", "A", "B"]),
  dns: z.literal("mx"),
  mailbox: z.literal("unknown"),
  basis: z.enum(["separate_team", "separate_posting", "separate_channel"]),
  active: z.boolean().optional(),
  issued: z.iso.date().optional(),
  posting_issued: z.iso.date().optional(),
  manual_checked: z.iso.date().optional(),
  role: name.optional(),
});

export function acceptsOutreach(
  input: unknown,
  r: Route,
  company: string,
  today: string,
) {
  const check = outreachSchema.safeParse(input);
  if (!check.success) return false;
  const proof = check.data;
  if (
    proof.company !== company ||
    proof.to !== r.destination ||
    proof.subject !== r.subject ||
    proof.source !== r.source ||
    proof.second !== r.second ||
    proof.active === false
  )
    return false;
  const date = proof.grade === "B" ? proof.posting_issued : proof.issued;
  if (!date || date > today) return false;
  const days = (Date.parse(today) - Date.parse(date)) / 86400000;
  if (proof.grade === "B")
    return (
      days <= 60 &&
      proof.active === true &&
      proof.basis === "separate_posting" &&
      !!proof.role &&
      !proof.issued &&
      proof.manual_checked === today &&
      r.purpose === "Introductions"
    );
  // Existing current A receipts remain readable under the original 30-day policy.
  return (
    !proof.posting_issued &&
    !proof.manual_checked &&
    !proof.role &&
    (days <= 30 || (proof.grade === "A" && days <= 60 && proof.active === true))
  );
}

const resultSchema = z.strictObject({
  outreach: outreachSchema.optional(),
  digest: z.hash("sha256"),
  checked: z.iso.date(),
  checker: name,
  verdict: z.enum(["pass", "hold", "block"]),
  reference: text,
});
type Result = z.infer<typeof resultSchema>;

async function readRows<T>(dir: string, file: string, schema: z.ZodType<T>) {
  const f = await open(join(dir, file), "r");
  try {
    const stat = await f.stat();
    if (!stat.isFile() || stat.size > 2_000_000) throw Error();
    const buf = Buffer.alloc(stat.size + 1);
    const { bytesRead } = await f.read(buf);
    if (bytesRead !== stat.size) throw Error();
    return z
      .array(schema)
      .max(5000)
      .parse(
        JSON.parse(
          new TextDecoder("utf-8", { fatal: true }).decode(
            buf.subarray(0, bytesRead),
          ),
        ),
      );
  } finally {
    await f.close();
  }
}

export const historyRows = (dir: string) =>
  readRows(dir, "contact-history.json", stopSchema);

function normalized(v: string) {
  return v
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
    .replace(
      /(?:\s+(?:ltd|limited|inc|llc|corp|corporation|plc|co|gmbh|company))+$/,
      "",
    )
    .replaceAll(" ", "");
}
type Identity = {
  company: string;
  aliases: string[];
  domain?: string;
  email?: string;
};
function keys(r: Identity) {
  const values = [r.company, ...r.aliases].map((v) => "name:" + normalized(v));
  if (r.domain) values.push("host:" + r.domain.replace(/^www\./, ""));
  if (r.email)
    values.push(
      "email:" + r.email.toLowerCase(),
      "host:" + r.email.split("@")[1].toLowerCase(),
    );
  return values;
}
export function identity(company: string, r: Route): Identity {
  return {
    company,
    aliases: r.aliases,
    domain: r.domain,
    email:
      r.channel === "Email" && email.safeParse(r.destination).success
        ? r.destination
        : undefined,
  };
}
// Resolve transitive links, including old aliases, without merging employer records.
export function matches(
  target: Identity,
  others: Identity[],
  stops: Stop[],
  formHost?: string,
) {
  const graph = new Map<string, Set<string>>();
  for (const item of [target, ...others, ...stops]) {
    const values = keys(item);
    for (const k of values) {
      const edges = graph.get(k) ?? new Set<string>();
      edges.add(values[0]);
      graph.set(k, edges);
    }
    for (const k of values) graph.get(values[0])!.add(k);
  }
  // A recorded domain also covers its subdomains. Only join domains
  // present in the records, never guess a shared registrable domain.
  for (const [host, edges] of graph) {
    if (!host.startsWith("host:")) continue;
    const labels = host.slice(5).split(".");
    while (labels.length > 2) {
      labels.shift();
      const parent = "host:" + labels.join(".");
      if (graph.has(parent)) {
        edges.add(parent);
        graph.get(parent)!.add(host);
      }
    }
  }
  const linked = new Set(keys(target));
  // A shared form service is a destination, never an employer alias.
  // Only the current request inherits stops on its host or a parent.
  if (formHost) {
    const labels = formHost.split(".");
    while (labels.length >= 2) {
      const key = "host:" + labels.join(".");
      if (graph.has(key)) linked.add(key);
      labels.shift();
    }
  }
  for (const key of linked) for (const k of graph.get(key)!) linked.add(k);
  return stops.filter((item) => linked.has(keys(item)[0]));
}

function publication(r: Route) {
  if (!email.safeParse(r.destination).success || !r.subject) return false;
  if (r.published === r.destination) return true;
  const m = /^mailto:([^?]+)(?:\?subject=([^&#]+))?$/i.exec(r.published);
  try {
    return (
      !!m &&
      m[1] === r.destination &&
      (!m[2] || decodeURIComponent(m[2]) === r.subject)
    );
  } catch {
    return false;
  }
}
function official(url: string, host: string) {
  const h = new URL(url).hostname;
  return h === host || h.endsWith("." + host);
}
export function restrictions(
  kind: string,
  r: Route,
  blocks: string[],
  today: string,
) {
  const reasons: string[] = [];
  if (!r.verified || r.checked !== today)
    reasons.push(
      "Verify the official instructions, restrictions and history today.",
    );
  if (r.history !== "No previous contact")
    reasons.push("Resolve previous or uncertain contact.");
  if (!normalized(r.domain) || r.aliases.some((v) => !normalized(v)))
    reasons.push("Check employer identity.");
  if (r.writing === "Unknown") reasons.push("Check writing restrictions.");
  if (
    !official(r.source, r.domain) ||
    [r.source, r.second, "https://" + r.domain].some(
      (u) => u && paused(u, blocks),
    )
  )
    reasons.push("Use an active official source on the employer domain.");
  if (r.channel === "Form") {
    if (
      !link.safeParse(r.destination).success ||
      r.destination !== r.published ||
      paused(r.destination, blocks)
    )
      reasons.push("Confirm the exact published HTTPS form.");
  } else {
    if (
      !publication(r) ||
      !official("https://" + r.destination.split("@")[1], r.domain) ||
      paused("https://" + r.destination.split("@")[1], blocks) ||
      /^(sales|support|help|info|contact|admin|hello|privacy|press|no[.-]?reply)(?:[+._-]|@)/i.test(
        r.destination,
      )
    )
      reasons.push(
        "Confirm a published recruiting address, link and exact subject.",
      );
    const page = (s: string) => {
      const u = new URL(s);
      return u.hostname + u.pathname.replace(/\/+$/, "");
    };
    if (
      !r.second ||
      !official(r.second, r.domain) ||
      page(r.source) === page(r.second) ||
      !r.independent
    )
      reasons.push(
        "Confirm the same address on two independent official pages.",
      );
  }
  if (
    r.purpose !== (kind === "Vacancy" ? "Applications" : "Introductions") &&
    !(r.purpose === "Form only" && r.channel === "Form")
  )
    reasons.push(
      "Check that this route welcomes this approach. Use any required form.",
    );
  return reasons;
}

export type ContactDecision = {
  status: "Hold" | "Blocked" | "Form checklist" | "Manual draft";
  reasons: string[];
  review?: Review;
  checker?: string;
  connected: boolean;
  screening: string;
  assistance: boolean;
  version: number;
  leadVersion: number;
};
export type Context = {
  dir: string;
  policy: Policy;
  blocks: string[];
  settings: Settings;
};
const query = z.object({
  id: z.hash("sha256"),
  leadVersion: z.int(),
  version: z.int().nonnegative(),
});
export async function recordStop(tx: Transaction, record: Stop) {
  const stop = stopSchema.parse(record);
  await tx.query(
    "INSERT INTO contact_stops VALUES($1,$2) ON CONFLICT DO NOTHING",
    [hash(stop), stop],
  );
}
export async function openContacts(db: PGlite) {
  await db.exec(
    "CREATE TABLE IF NOT EXISTS contact_reviews(lead text REFERENCES leads(id),version int,review jsonb NOT NULL, PRIMARY KEY(lead,version)); CREATE TABLE IF NOT EXISTS contact_stops(id text PRIMARY KEY,record jsonb NOT NULL); CREATE TABLE IF NOT EXISTS contact_requirements(name text PRIMARY KEY)",
  );
  async function protect(settings: Settings) {
    for (const key of ["connected", "checker"] as const) {
      if (settings[key])
        await db.query(
          "INSERT INTO contact_requirements VALUES($1) ON CONFLICT DO NOTHING",
          [key],
        );
      else if (
        (
          await db.query(
            "SELECT name FROM contact_requirements WHERE name=$1",
            [key],
          )
        ).rows.length
      )
        throw Error("Restore private contact configuration.");
    }
  }
  async function action(op: string, input: unknown, ctx: Context) {
    return db.transaction((tx) => contactDecision(tx, op, input, ctx));
  }
  return { protect, action };
}

// B10 callers should evaluate "check" inside the same transaction as draft writes.
// Match both versions and the exact subject, destination and writing limits before preparing.
export async function contactDecision(
  tx: Transaction,
  op: string,
  input: unknown,
  ctx: Context,
  inspect?: (lead: Lead, hits: Stop[], records: Stop[]) => void,
): Promise<ContactDecision> {
  const { dir, policy, blocks, settings } = ctx;
  const { id, leadVersion, version } = query.parse(input);
  const row = (
    await tx.query<{ ref: Reference } & Omit<Lead, keyof Reference>>(
      "SELECT id,ref,version,note,dismissed,(SELECT jsonb_agg(review ORDER BY revision DESC) FROM evidence_reviews WHERE lead=leads.id) AS reviews FROM leads WHERE id=$1",
      [id],
    )
  ).rows[0];
  if (!row || row.version !== leadVersion) throw Error("Conflict");
  const lead = { ...row.ref, ...row };
  const today = dateAt(policy.timeZone);
  const evidence = lead.reviews?.[0]?.digest ?? "";
  const checker = settings.checker ?? policy.gate;
  const connected = settings.connected || !!checker;
  let review: Review | undefined = (
    await tx.query<{ review: Review }>(
      "SELECT review FROM contact_reviews WHERE lead=$1 ORDER BY version DESC LIMIT 1",
      [id],
    )
  ).rows[0]?.review;
  if (op !== "load" && (review?.version ?? 0) !== version)
    throw Error("Conflict");
  if (op === "route") {
    const { route } = z.object({ route: routeSchema }).parse(input);
    if (route.checked > today || !evidence) throw Error();
    const revision = version + 1;
    review = {
      route,
      version: revision,
      recorded: new Date().toISOString(),
      evidence,
      digest: hash([id, revision, evidence, route, checker, connected]),
    };
    await tx.query("INSERT INTO contact_reviews VALUES($1,$2,$3)", [
      id,
      revision,
      review,
    ]);
    if (route.history === "Yes")
      await recordStop(tx, {
        ...identity(lead.company, route),
        status: "Pending",
        checked: route.checked,
        reference: route.reference,
      });
  } else if (op === "stop") {
    const { stop } = z
      .object({ stop: stopSchema.omit({ company: true }) })
      .parse(input);
    if (stop.checked > today) throw Error();
    await recordStop(tx, { ...stop, company: lead.company });
  } else if (op !== "load" && op !== "check") throw Error();

  const reasons: string[] = [];
  const gates = policy.gate ? await receipts(dir) : [];
  const screening = decide(lead, policy, blocks, gates).status;
  if (
    lead.dismissed ||
    !["Qualified", "Invited", "Exploratory"].includes(screening)
  )
    reasons.push("Recheck the opportunity before preparation.");
  if (connected) {
    try {
      const rows = await historyRows(dir);
      if (rows.some((s) => s.checked > today)) throw Error();
      const records = rows.map((s) => ({ id: hash(s), record: s }));
      await tx.query(
        "INSERT INTO contact_stops SELECT id,record FROM jsonb_to_recordset($1::jsonb) AS x(id text,record jsonb) ON CONFLICT DO NOTHING",
        [JSON.stringify(records)],
      );
    } catch {
      reasons.push("Restore a valid contact-history.json and recheck.");
    }
  }
  let manualOnly = true;
  const r = review?.route;
  if (!r || !review) reasons.push("Record a dated route and history review.");
  else {
    if (
      review.evidence !== evidence ||
      review.digest !==
        hash([
          id,
          review.version,
          evidence,
          routeSchema.parse(r),
          checker,
          connected,
        ])
    )
      reasons.push("Evidence or policy changed. Verify this route again.");
    reasons.push(...restrictions(lead.kind, r, blocks, today));
    const prior = (
      await tx.query<{ purpose: string }>(
        "SELECT DISTINCT review->'route'->>'purpose' AS purpose FROM contact_reviews WHERE lead=$1 AND review->>'evidence'=$2",
        [id, evidence],
      )
    ).rows.map((row) => row.purpose);
    manualOnly = !!(
      await tx.query(
        "SELECT 1 FROM contact_reviews WHERE lead=$1 AND review->>'evidence'=$2 AND review->'route'->>'writing' IN ('Unaided','Manual') LIMIT 1",
        [id, evidence],
      )
    ).rows.length;
    if (prior.includes("Not invited"))
      reasons.push(
        "Contact was not invited. Revisit the hiring evidence if instructions changed.",
      );
    if (r.channel === "Email" && prior.includes("Form only"))
      reasons.push(
        "Form only. Revisit the hiring evidence if instructions changed.",
      );
    if (checker) {
      let results: Result[] = [];
      try {
        results = await readRows(dir, "route-results.json", resultSchema);
      } catch {}
      const found = results.filter(
        (v) =>
          v.checker === checker &&
          v.checked === today &&
          v.digest === review.digest,
      );
      if (found.length !== 1 || found[0].verdict !== "pass")
        reasons.push("One current passing route receipt is required.");
      else if (checker === "outreach-v2" && r.channel === "Email") {
        if (!acceptsOutreach(found[0].outreach, r, lead.company, today))
          reasons.push(
            "Check the exact route, hiring dates and any required manual review.",
          );
      }
    }
  }

  const identities = (
    await tx.query<{ company: string; route: Route }>(
      "SELECT ref->>'company' AS company, review->'route' AS route FROM contact_reviews JOIN leads ON leads.id=contact_reviews.lead",
    )
  ).rows.map((v) => identity(v.company, v.route));
  const records = (
    await tx.query<{ record: Stop }>("SELECT record FROM contact_stops")
  ).rows.map((v) => v.record);
  const hits = matches(
    r ? identity(lead.company, r) : { company: lead.company, aliases: [] },
    identities,
    records,
    r?.channel === "Form" && link.safeParse(r.destination).success
      ? new URL(r.destination).hostname
      : undefined,
  );
  inspect?.(lead, hits, records);
  if (!normalized(lead.company)) reasons.push("Check the company name.");
  const blocked = hits.some((h) =>
    ["Opt-out", "Bounced", "Excluded"].includes(h.status),
  );
  if (hits.length)
    reasons.push(
      "Possible contact match · " +
        [...new Set(hits.map((h) => h.status))].join(", ") +
        ". Compare names, aliases and channels. Do not retry.",
    );
  const status = blocked
    ? "Blocked"
    : reasons.length
      ? "Hold"
      : r?.channel === "Form"
        ? "Form checklist"
        : "Manual draft";
  return {
    status,
    reasons,
    review,
    checker,
    connected,
    screening,
    assistance:
      !manualOnly &&
      status === "Manual draft" &&
      r?.writing === "Assistance permitted",
    version: review?.version ?? 0,
    leadVersion,
  };
}
