import { useRef, useState } from "react";
import type { Discovery } from "../server/jobicy.ts";
import { jobSearch, type Filters } from "./jobicy.ts";
import { guides, professions, stageIdeas, workIdeas } from "./professions.ts";

const when = (value?: number) =>
  value ? new Date(value).toLocaleString() : "Never";
export function JobSearch({
  state,
  profession = "Custom role",
  stage = "Choose later",
  engagement = "",
  locked,
  busy,
  search,
  navigate,
}: {
  state?: Discovery;
  profession?: keyof typeof guides;
  stage?: keyof typeof stageIdeas;
  engagement?: string;
  locked: boolean;
  busy: boolean;
  search: (query?: Filters) => void;
  navigate: (name: string) => void;
}) {
  const [filters, set] = useState({
    industry: "",
    geo: "",
    tag: "",
  });
  const [choice, choose] = useState(profession);
  const keywords = useRef<HTMLInputElement>(null);
  const guide = guides[choice];
  const h = state?.health;
  // The first availability check reads local status only. Keep the local
  // preview editable then, but freeze filters during an actual search.
  const lockFilters = busy && !!h;
  const cooling = !!h && h.until > Date.now();
  return (
    <>
      <label>
        Profession for this search
        <select
          disabled={lockFilters}
          value={choice}
          onChange={(e) => {
            if (filters.tag && filters.tag === guide.terms)
              set({ ...filters, tag: "" });
            choose(e.target.value as keyof typeof guides);
          }}
        >
          {professions.map((v) => (
            <option key={v}>{v}</option>
          ))}
        </select>
      </label>
      {locked && (
        <small>
          Open My profile to resume your saved guidance. Changes here only
          affect this search.
        </small>
      )}
      <div className="query" aria-live="polite">
        <p>{guide.employer}</p>
        {stageIdeas[stage] && <p>{stageIdeas[stage]}</p>}
        {workIdeas[engagement] && <p>{workIdeas[engagement]}</p>}
        <p>
          <b>Check the hiring page first.</b> {guide.question}
        </p>
        <small>
          Only ask if the employer invites questions. News alone is not an
          invitation.
        </small>
      </div>
      <p>
        Jobicy covers recent remote vacancies from the last seven days. Local,
        on-site and hybrid roles, internships and project work may be missing.
        Check eligibility and pay separately.
      </p>
      <small>
        Save an official page with Add company or open Feed inbox to add a
        permitted public RSS or Atom feed.
      </small>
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
        autoComplete="off"
        spellCheck={false}
        onSubmit={(event) => event.preventDefault()}
      >
        <div className="split">
          <label>
            Industry
            <input
              maxLength={70}
              pattern="[a-z0-9,\-]+"
              placeholder="All industries"
              value={filters.industry}
              disabled={lockFilters}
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
              disabled={lockFilters}
              onChange={(e) => set({ ...filters, geo: e.target.value })}
            />
          </label>
        </div>
        <small>
          Use Jobicy slugs like marketing or apac. Leave blank for all.
        </small>
        {guide.terms && (
          <div className="query">
            <p>{guide.terms}</p>
            <button
              type="button"
              disabled={lockFilters || filters.tag === guide.terms}
              onClick={() => {
                set({ ...filters, tag: guide.terms });
                keywords.current?.focus();
              }}
            >
              {filters.tag ? "Replace keywords" : "Use suggested keywords"}
            </button>
          </div>
        )}
        <label>
          Keywords
          <input
            ref={keywords}
            maxLength={140}
            placeholder="Public titles or skills"
            value={filters.tag}
            disabled={lockFilters}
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
          <button
            type="button"
            disabled={busy || state?.paused}
            className="primary"
            onClick={(e) => {
              if (
                h &&
                !cooling &&
                !state?.paused &&
                e.currentTarget.form?.reportValidity()
              )
                search(filters);
            }}
          >
            Search Jobicy
          </button>
        )}
      </form>
    </>
  );
}
