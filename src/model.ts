export type Source = { company: string; url: string };
export type Project = {
  name: string;
  proof: string;
  verification?: string;
  terms: string[];
  link?: string;
};
export type Entry = {
  key: string;
  title: string;
  summary: string;
  url: string;
  published: string | null;
};
export type Review = "inbox" | "saved" | "dismissed";
export type Change = {
  id: string;
  company: string;
  source: string;
  seen: string;
  entry: Entry;
  previous: Entry | null;
  review: Review;
};
export type Health = Source & {
  removable?: boolean;
  paused?: boolean;
  last: string | null;
  error: string | null;
  attempts: number;
};
export type State = {
  changes: Change[];
  health: Health[];
  projects: Project[];
};
export function matches(entry: Entry, projects: Project[]) {
  const words = (t: string) =>
    " " +
    t
      .normalize("NFKC")
      .toLowerCase()
      .replace(/[^\p{L}\p{N}+#]+/gu, " ")
      .trim() +
    " ";
  const haystack = words(entry.title + " " + entry.summary);
  return projects
    .map((p) => ({
      ...p,
      terms: p.terms.filter(
        (t) => words(t).trim() && haystack.includes(words(t)),
      ),
    }))
    .filter((p) => p.terms.length)
    .sort((a, b) => b.terms.length - a.terms.length);
}
export function brief(change: Change, projects: Project[]) {
  return {
    format: "company-watch/1",
    ...change,
    matches: matches(change.entry, projects),
    hiring: "unknown",
    eligibility: "unknown",
    pay: "unknown",
  };
}
