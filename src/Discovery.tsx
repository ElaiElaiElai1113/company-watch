import { useState } from "react";
import type { Discovery } from "../server/jobicy.ts";
import { jobSearch, type Filters } from "./jobicy.ts";

const when = (value?: number) =>
  value ? new Date(value).toLocaleString() : "Never";
export function JobSearch({
  state,
  busy,
  search,
  navigate,
}: {
  state?: Discovery;
  busy: boolean;
  search: (query?: Filters) => void;
  navigate: (name: string) => void;
}) {
  const [filters, set] = useState({
    industry: "engineering",
    geo: "",
    tag: "",
  });
  const h = state?.health;
  const cooling = !!h && h.until > Date.now();
  return (
    <>
      <p>
        Remote vacancies from the last seven days. Coverage varies by region.
        Check eligibility and pay separately.
      </p>
      <div className="actions">
        <button disabled={busy} onClick={() => navigate("add")}>
          Add company
        </button>
        <button disabled={busy} onClick={() => navigate("import")}>
          Import report
        </button>
      </div>
      <form
        className="discovery"
        onSubmit={(event) => {
          event.preventDefault();
          if (h && !cooling && !state?.paused) search(filters);
        }}
      >
        <div className="split">
          <label>
            Industry
            <input
              maxLength={70}
              pattern="[a-z0-9,\-]+"
              placeholder="All industries"
              value={filters.industry}
              disabled={busy}
              onChange={(e) => set({ ...filters, industry: e.target.value })}
            />
          </label>
          <label>
            Region
            <input
              maxLength={70}
              pattern="[a-z0-9,\-]+"
              placeholder="All regions"
              value={filters.geo}
              disabled={busy}
              onChange={(e) => set({ ...filters, geo: e.target.value })}
            />
          </label>
        </div>
        <small>
          Use Jobicy slugs like marketing or apac. Leave blank for all.
        </small>
        <label>
          Keywords
          <input
            maxLength={140}
            placeholder="Python, React"
            value={filters.tag}
            disabled={busy}
            onChange={(e) => set({ ...filters, tag: e.target.value })}
          />
        </label>
        <small>
          Separate alternatives with commas. Use public terms only, at least two
          characters each.
        </small>
        <div className="query">
          <b>Request preview</b>
          <code>{jobSearch(filters).href}</code>
          <small>
            Only these filters and page cursors go to Jobicy. Up to three pages,
            once an hour. Searches start on request only and update expiry dates
            for saved listings.
          </small>
        </div>
        <div aria-live="polite">
          {state?.paused ? (
            <b>Jobicy is paused in config.json. Use a manual reference.</b>
          ) : (
            h && <b>{h.message}</b>
          )}
          {h && (
            <small>
              Last attempt · {when(h.attempt)} · {h.pages}{" "}
              {h.pages === 1 ? "page" : "pages"}
              <br />
              Last complete search · {when(h.success)}
            </small>
          )}
          {cooling && h && <p>Next search available after {when(h.until)}.</p>}
        </div>
        {(!h || cooling) && !state?.paused ? (
          <button type="button" disabled={busy} onClick={() => search()}>
            Check availability
          </button>
        ) : (
          <button disabled={busy || state?.paused} className="primary">
            Search Jobicy
          </button>
        )}
      </form>
    </>
  );
}
