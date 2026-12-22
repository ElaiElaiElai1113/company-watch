import type { Client } from "../server/clients.ts";

export const targets = {
  Buyer: 10,
  Agency: 8,
  Problem: 5,
  Referral: 4,
  General: 3,
};
export const lanes = [
  "Buyer",
  "Agency",
  "Problem",
  "Referral",
  "General",
] as const;
export const events = [
  "Introduction",
  "Conversation",
  "Estimate",
  "Paid trial",
  "Contract",
] as const;
export const routes = [
  "Unchecked",
  "Invited",
  "Form only",
  "Marketplace",
  "Blocked",
] as const;
export const requests = ["Unknown", "Specific need", "Paid project"] as const;
export const offers = {
  "Bug fix": [
    "$75–200",
    "One reproducible issue, a patch and a regression check. Excludes redesign and rollout.",
  ],
  Automation: [
    "$150–500",
    "One repetitive task, one input format and a safe retry. Excludes historical imports.",
  ],
  Integration: [
    "$150–400",
    "One event to one destination with duplicate handling. Excludes two-way sync.",
  ],
  "Browser test": [
    "$100–300",
    "One browser journey with a test report. Fixes are separate.",
  ],
};
export const services = [
  "Unmatched",
  "Bug fix",
  "Automation",
  "Integration",
  "Browser test",
] as const;
export function clientRank(c: Partial<Client>, now: number) {
  const age = (now - Date.parse(c.published || "")) / 3600000;
  const freshness = !(age >= 0)
    ? 0
    : age <= 24
      ? 20
      : age <= 72
        ? 15
        : age <= 168
          ? 5
          : 0;
  const need =
    c.request === "Paid project" ? 35 : c.request === "Specific need" ? 20 : 0;
  const fit = c.fit?.trim() ? 20 : 0,
    budget = c.budget?.trim() ? 15 : 0,
    urgency = c.deadline?.trim() ? 10 : 0;
  const text = c.need || "";
  const service: Client["service"] =
    /playwright|end.to.end|browser test|testing|regression/i.test(text)
      ? "Browser test"
      : /bug|fix|broken|crash/i.test(text)
        ? "Bug fix"
        : /integrat|webhook|sync|api\b|crm/i.test(text)
          ? "Integration"
          : /automat|manual|repetitive|data entry/i.test(text)
            ? "Automation"
            : "Unmatched";
  return {
    freshness,
    need,
    fit,
    budget,
    urgency,
    service,
    score: need + fit + budget + urgency + freshness,
  };
}
type Outcome = Pick<Client, "source" | "paid" | "events">;
export function clientTotals(rows: Outcome[]) {
  const groups = new Map<string, Outcome[]>();
  for (const row of rows) {
    const key = row.source.trim().toLowerCase();
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(row);
  }
  return [...groups.values()].map((group) => ({
    source: group[0].source,
    total: group.length,
    counts: Object.fromEntries(
      events.map((e) => [e, group.filter((c) => c.events.includes(e)).length]),
    ),
    cents: group.reduce((sum, c) => sum + Math.round(Number(c.paid) * 100), 0),
  }));
}
export function signal(text: string) {
  if (
    /\bunpaid\b|equity.only|no budget|volunteer|for hire|not hiring/i.test(text)
  )
    return;
  if (
    /subcontract|overflow (work|support)|white.label partner|freelance partners/i.test(
      text,
    )
  )
    return "Agency";
  if (
    /looking for|need (a|help|someone)|seeking|hiring|wanted/i.test(text) &&
    /develop|freelanc|automat|integrat|software|webhook|shopify|test|crm|bug|contractor|engineer|saas/i.test(
      text,
    )
  )
    return "Buyer";
  if (
    /manual (entry|process)|manually|duplicate (bookings|orders)|broken checkout|repetitive task/i.test(
      text,
    )
  )
    return "Problem";
}

export function buyerKey(company: string) {
  const words =
    company
      .normalize("NFKC")
      .toLowerCase()
      .match(/[\p{L}\p{N}]+/gu) ?? [];
  while (
    words.length &&
    ["inc", "llc", "ltd", "limited", "corp"].includes(words.at(-1)!)
  )
    words.pop();
  return words.join("");
}

export function newProspects(candidates: Client[], saved: Client[]) {
  const known = new Set(saved.map((c) => buyerKey(c.company)));
  const links = new Set(saved.map((c) => c.url));
  return candidates.filter((c) => {
    const key = buyerKey(c.company);
    if (!key || known.has(key) || links.has(c.url)) return false;
    known.add(key);
    links.add(c.url);
    return true;
  });
}
