import { z } from "zod";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { link, paused } from "./references.ts";
import type { Lead } from "./leads.ts";
import {
  amount as number,
  iso,
  zone,
  type Preferences,
  type SavedProfile,
} from "./profile.ts";
import { criteria, keys } from "../src/profile.ts";
const answer = z.enum(["Unknown", "Yes", "No"]).default("Unknown");
const text = z.string().trim().max(900);
const empty = z.literal("");
export const policySchema = z.strictObject({
  currency: iso.default("USD"),
  minimum: number.optional(),
  inclusive: z.boolean().default(false),
  timeZone: zone.default(Intl.DateTimeFormat().resolvedOptions().timeZone),
  location: text.default(""),
  preference: text.default(""),
  gate: z.string().trim().min(1).max(100).optional(),
});
export type Policy = z.infer<typeof policySchema> & {
  guided?: { revision: number; preferences: Preferences; locked: boolean };
};
export function configured(p: Policy) {
  return !!(p.gate || p.minimum);
}
export function effective(p: Policy, s: SavedProfile): Policy {
  if (!s.revision) return p;
  const { preferences } = s.profile;
  const { pay, zone } = preferences;
  return {
    ...p,
    ...(!configured(p)
      ? {
          timeZone: zone.value || p.timeZone,
          currency: pay.currency || p.currency,
          minimum: pay.priority === "Required" ? pay.value : undefined,
          inclusive: pay.inclusive,
        }
      : {}),
    guided: { revision: s.revision, preferences, locked: configured(p) },
  };
}
export const evidenceSchema = z
  .object({
    official: link,
    excerpt: text.refine(Boolean),
    checked: z.iso.date(),
    guard: answer,
    open: answer,
    location: answer,
    requirements: answer,
    matches: z
      .partialRecord(z.enum(keys), answer)
      .transform((row) =>
        Object.fromEntries(keys.filter((k) => row[k]).map((k) => [k, row[k]])),
      )
      .optional(),
    deadline: z.iso.datetime({ offset: true }).or(empty).default(""),
    currency: iso.or(empty).default(""),
    period: z.enum(["hour", "week", "month", "year"]).default("hour"),
    low: number.or(empty).default(""),
    high: number.or(empty).default(""),
    hours: number
      .refine((v) => Number(v) <= 168)
      .or(empty)
      .default(""),
    payProof: text.default(""),
    fx: number.or(empty).default(""),
    fxDate: z.iso.date().or(empty).default(""),
    fxUrl: link.or(empty).default(""),
    fit: z.array(z.int().min(0).max(100)).length(4).optional(),
    fitProof: text.default(""),
  })
  .refine((v) => !v.high || (!!v.low && scaled(v.low) <= scaled(v.high)));
export type Evidence = z.infer<typeof evidenceSchema>;
export type Review = {
  profileRevision?: number;
  facts: Evidence;
  digest: string;
  revision: number;
  recorded: string;
};
export type Decision = {
  status:
    "Hold" | "Excluded" | "Qualified" | "Research" | "Exploratory" | "Invited";
  reasons: string[];
  score?: number;
  preferred?: number;
  rate?: string;
};
export function dateAt(zone: string, now = new Date()) {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: zone }).format(now);
}
export function hash(data: unknown) {
  return createHash("sha256").update(JSON.stringify(data)).digest("hex");
}
const scale = 100000000n;
function scaled(v: string) {
  const [i, f = ""] = v.split(".");
  return BigInt(i) * scale + BigInt(f.padEnd(8, "0"));
}
export function pay(v: Evidence, p: Policy, day: string) {
  if (!v.low || !v.currency || !v.payProof)
    return { missing: "Verify guaranteed base and currency" };
  const target = p.guided?.locked ? undefined : p.guided?.preferences.pay;
  const period =
    target && target.priority !== "Undecided" ? target.period : "hour";
  if ((v.period === "hour") !== (period === "hour") && !v.hours)
    return { missing: "Verify weekly paid hours" };
  const foreign = v.currency !== p.currency;
  if (foreign && (!v.fx || v.fxDate !== day || !v.fxUrl))
    return { missing: "Verify today's exchange rate" };
  const annual = {
    hour: v.hours ? scaled(v.hours) * 52n : scale,
    week: 52n * scale,
    month: 12n * scale,
    year: scale,
  };
  const divisor = (foreign ? scaled(v.fx) : scale) * annual[period];
  const factor = annual[v.period] * scale;
  const hourly = (amount: string) => scaled(amount) * factor;
  const low = hourly(v.low);
  const rate =
    p.currency +
    " " +
    (Number(low) / Number(divisor) / Number(scale)).toFixed(4) +
    " / " +
    (period === "hour" ? "paid hour" : period) +
    " (rounded)";
  const minimum =
    p.minimum || (target?.priority === "Preferred" ? target.value : "");
  if (!minimum) return { rate };
  const cutoff = scaled(minimum) * divisor;
  const below = (amount: bigint) =>
    p.inclusive ? amount < cutoff : amount <= cutoff;
  if (below(hourly(v.high || v.low)))
    return { rate, exclude: "Base below the required rate" };
  if (below(low))
    return { rate, missing: "Range requires a guaranteed higher offer" };
  return { rate };
}
export function screen(
  kind: string,
  v: Evidence,
  p: Policy,
  blocks: string[],
  now = new Date(),
): Decision {
  if (!["Vacancy", "Invitation"].includes(kind))
    return { status: "Research", reasons: ["No hiring evidence"] };
  const day = dateAt(p.timeZone, now);
  const payCheck = pay(v, p, day);
  const excluded: string[] = [],
    hold: string[] = [],
    missing: string[] = [];
  if (v.open === "No") excluded.push("Closed");
  if (v.location === "No")
    excluded.push("Location or work authorization conflict");
  if (v.requirements === "No") excluded.push("Mandatory requirement mismatch");
  if (v.deadline && Date.parse(v.deadline) <= now.getTime())
    excluded.push("Deadline passed");
  if (p.minimum && payCheck.exclude) excluded.push(payCheck.exclude);
  const preferences: string[] = [];
  let preferred = 0;
  const prefs = p.guided?.preferences;
  if (prefs) {
    if (
      p.guided?.locked &&
      (prefs.pay.value || prefs.pay.currency || prefs.zone.value)
    )
      hold.push(
        "Configured screening changed. Review your profile and clear overlapping settings.",
      );
    for (const key of keys) {
      const { priority } = prefs[key];
      const match = v.matches?.[key] ?? "Unknown";
      const label = criteria[key];
      if (priority === "Required") {
        if (match === "No") excluded.push(label + " mismatch");
        if (match === "Unknown") hold.push("Check " + label.toLowerCase());
      }
      if (priority === "Preferred") {
        if (match === "Yes") preferred++;
        preferences.push(label + " preference · " + match);
      }
    }
    if (prefs.pay.priority === "Preferred") {
      const match = payCheck.missing
        ? "Unknown"
        : payCheck.exclude
          ? "No"
          : "Yes";
      if (match === "Yes") preferred++;
      preferences.push("Pay preference · " + match);
    }
  }
  if (v.guard !== "Yes") hold.push("Review source restrictions and warnings");
  if (v.checked !== day) hold.push("Recheck original today");
  if ([v.official, v.fxUrl].some((url) => url && paused(url, blocks)))
    hold.push("Paused source");
  if (v.open === "Unknown") hold.push("Confirm active hiring instructions");
  if (v.requirements === "Unknown") hold.push("Check mandatory requirements");
  if (v.location === "Unknown")
    missing.push("Confirm location and work rights");
  if (payCheck.missing && p.minimum) missing.push(payCheck.missing);
  const invitation = kind === "Invitation";
  const status = excluded.length
    ? "Excluded"
    : hold.length
      ? "Hold"
      : missing.length
        ? invitation
          ? "Exploratory"
          : "Hold"
        : invitation
          ? "Invited"
          : "Qualified";
  const reasons = [...excluded, ...hold, ...missing];
  if (!p.minimum && payCheck.missing) reasons.push("Optional pay unverified");
  if (!reasons.length) reasons.push("All required criteria met");
  const score =
    status === "Qualified" && v.fit && v.fitProof
      ? v.fit.reduce((n, x, i) => n + x * [30, 25, 15, 30][i], 0) / 100
      : undefined;
  return {
    status,
    reasons: [...reasons, ...preferences],
    score,
    rate: payCheck.rate,
    preferred:
      status === "Qualified" && preferences.length ? preferred : undefined,
  };
}
const receipt = z.object({
  digest: z.string(),
  checked: z.iso.date(),
  policy: z.string(),
  verdict: z.enum(["pass", "hold", "exclude"]),
  reason: text.refine(Boolean),
});
export type Receipt = z.infer<typeof receipt>;
export async function receipts(dir: string) {
  try {
    return z
      .array(receipt)
      .parse(
        JSON.parse(await readFile(join(dir, "gate-results.json"), "utf8")),
      );
  } catch {
    return [];
  }
}
export function decide(
  lead: Lead,
  p: Policy,
  blocks: string[],
  results: Receipt[],
  now = new Date(),
): Decision {
  if (lead.expires && Date.parse(lead.expires) <= now.valueOf())
    return { status: "Excluded", reasons: ["Jobicy listing expired"] };
  const item = lead.reviews?.[0];
  if (!item)
    return { status: "Research", reasons: ["Check original evidence"] };
  if ((item.profileRevision ?? 0) !== (p.guided?.revision ?? 0))
    return {
      status: "Hold",
      reasons: ["Search preferences changed. Recheck evidence."],
    };
  const verdict = screen(lead.kind, item.facts, p, blocks, now);
  if (verdict.status === "Excluded" || verdict.status === "Research")
    return verdict;
  if (paused(lead.url, blocks) || blocks.includes(lead.provider.toLowerCase()))
    return { status: "Hold", reasons: ["Source paused"] };
  if (
    item.digest !== fingerprint(lead.id, item.revision, item.facts, p, blocks)
  )
    return { status: "Hold", reasons: ["Policy changed. Recheck evidence."] };
  if (p.gate && lead.kind === "Vacancy") {
    const found = results.filter(
      (r) =>
        r.policy === p.gate &&
        r.digest === item.digest &&
        r.checked === dateAt(p.timeZone, now),
    );
    if (found.length !== 1)
      return {
        status: "Hold",
        reasons: [
          "One current private gate receipt is required",
          ...verdict.reasons.filter((s) => s !== "All required criteria met"),
        ],
      };
    const r = found[0];
    if (r.verdict !== "pass")
      return {
        status: r.verdict === "exclude" ? "Excluded" : "Hold",
        reasons: [r.reason],
      };
  }
  return verdict;
}
export function fingerprint(
  id: string,
  revision: number,
  facts: Evidence,
  p: Policy,
  blocks: string[],
) {
  const { guided, ...base } = p;
  return hash([
    id,
    revision,
    evidenceSchema.parse(facts),
    policySchema.parse(base),
    blocks,
    ...(guided ? [guided] : []),
  ]);
}
