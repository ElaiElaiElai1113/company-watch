export type Filters = { industry: string; geo: string; tag: string };

export function jobSearch(filters: Filters) {
  const url = new URL("https://jobicy.com/api/jobs?count=100");
  for (const key of ["industry", "geo", "tag"] as const) {
    const value = filters[key].trim();
    if (value) url.searchParams.set(key, value);
  }
  return url;
}
