import React, { useEffect, useState, useRef } from "react";
import { createRoot } from "react-dom/client";
import {
  Radar,
  RefreshCw,
  Bookmark,
  Archive,
  ArrowUpRight,
  Download,
  Check,
  Search,
  Rss,
  Undo2,
  ChevronLeft,
  FileCheck2,
  ArrowRight,
} from "lucide-react";
import "@fontsource-variable/manrope/index.css";
import "@fontsource-variable/source-serif-4/index.css";
import "./style.css";
import { Practice } from "./Practice.tsx";
import { start, simulate } from "./demo.ts";
import {
  brief,
  matches,
  type State,
  type Change,
  type Review,
} from "./model.ts";
const tabs = { inbox: "Inbox", saved: "Saved", dismissed: "Dismissed" };
const date = (s: string | null) =>
  s
    ? new Date(s).toLocaleDateString("en", {
        month: "short",
        day: "numeric",
        year: "numeric",
      })
    : "Undated";
const stamp = (s: string | null) =>
  s ? new Date(s).toLocaleString() : "Never";
async function api(path: string): Promise<State> {
  const res = await fetch(
    "/api/" + path,
    path === "state"
      ? {}
      : { method: "POST", headers: { "X-Watch-Action": "1" } },
  );
  if (!res.ok) throw Error();
  return res.json();
}
function exportBrief(c: Change, data: State, demo: boolean) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(
    new Blob([JSON.stringify({ ...brief(c, data.projects), demo }, null, 2)], {
      type: "application/json",
    }),
  );
  a.download =
    (demo ? "sample-" : "") + "research-" + c.id.slice(0, 10) + ".json";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
function App({
  sample = false,
  Manager,
}: {
  sample?: boolean;
  Manager?: typeof import("./workspace.tsx").FeedManager;
}) {
  const demo = import.meta.env.MODE !== "workspace" || sample;
  const [data, set] = useState<State>(
    demo ? start : { changes: [], projects: [], health: [] },
  );
  const [busy, pending] = useState(!demo),
    [ready, loaded] = useState(false),
    [editing, edit] = useState(false),
    [error, problem] = useState(false),
    [notice, say] = useState("");
  const [tab, view] = useState<Review>("inbox"),
    [id, pick] = useState(""),
    [query, search] = useState(""),
    [filter, limit] = useState(false),
    [open, show] = useState(false);
  const detail = useRef<HTMLElement>(null);
  const bad = data.health.filter((h) => !h.paused && h.error);
  const enabled = data.health.filter((h) => !h.paused).length;
  const changes = data.changes
    .slice()
    .sort(
      (a, b) =>
        Date.parse(b.entry.published || b.seen) -
        Date.parse(a.entry.published || a.seen),
    );
  const rows = changes.filter(
    (c) =>
      c.review === tab &&
      [c.company, c.entry.title, c.entry.summary]
        .join(" ")
        .toLowerCase()
        .includes(query.trim().toLowerCase()) &&
      (!filter || matches(c.entry, data.projects).length),
  );
  const c = rows.find((a) => a.id === id) ?? rows[0];
  const results = c ? matches(c.entry, data.projects) : [];
  function switchTab(t: Review) {
    view(t);
    show(false);
    pick("");
    search("");
    limit(false);
  }
  async function run(path: string, status?: Review) {
    pending(true);
    problem(false);
    say("");
    try {
      let next = data;
      if (!demo) next = await api(path);
      else if (status)
        next = {
          ...data,
          changes: data.changes.map((a) =>
            a.id === c.id ? { ...a, review: status } : a,
          ),
        };
      else next = simulate(data, path === "timeout");
      set(next);
      loaded(true);
      if (status) {
        say(c.company + " moved to " + tabs[status] + ".");
        show(false);
        pick("");
      } else if (path === "check") {
        const count = next.changes.length - data.changes.length;
        say(count + " new " + (count === 1 ? "change" : "changes") + ".");
        if (count > 0) {
          switchTab("inbox");
          if (demo) pick("3");
        }
      }
    } catch {
      problem(true);
    } finally {
      pending(false);
    }
  }
  useEffect(() => {
    if (!demo) void run("state");
  }, []);
  useEffect(() => {
    if (open && window.matchMedia("(max-width:800px)").matches)
      detail.current?.focus();
  }, [id, open]);
  function move(t: Review) {
    void run("review/" + c.id + "/" + t, t);
  }
  const issue = bad.some((h) => h.url === c?.source);
  return (
    <>
      {!demo && (
        <header>
          <div className="wrap bar">
            <div className="brand">
              <Radar />
              Company Watch
            </div>
            <div className="mode">
              <i />
              Private workspace
            </div>
          </div>
        </header>
      )}
      <main className={"wrap " + (open ? "reading" : "")}>
        <div className="intro">
          <div>
            <h1 tabIndex={-1}>Research inbox</h1>
            <p>Track company updates and connect them to your work.</p>
          </div>
          <div className="actions">
            {demo && (
              <button
                className="quiet"
                disabled={busy}
                onClick={() => run("timeout")}
              >
                Simulate timeout
              </button>
            )}
            <button
              className="primary"
              disabled={busy || (!demo && !enabled)}
              onClick={() => run("check")}
            >
              <RefreshCw />
              {busy && !editing
                ? "Checking…"
                : bad.length
                  ? "Retry check"
                  : "Run check"}
            </button>
          </div>
        </div>
        {Manager && ready && (
          <Manager
            health={data.health}
            busy={busy}
            pending={(value) => {
              edit(value);
              pending(value);
            }}
            update={(next) => {
              set(next);
              show(false);
              say("");
              problem(false);
            }}
          />
        )}
        {error && (
          <div className="warn" role="alert">
            Cannot reach the local workspace. Check the server and reload before
            retrying. <button onClick={() => run("state")}>Reload</button>
          </div>
        )}
        {bad.length > 0 && (
          <div className="warn" role="alert">
            {bad.length} feeds failed. Previous results may be stale.{" "}
            {bad[0].error} after {bad[0].attempts} attempts. Last success{" "}
            {stamp(bad[0].last)}.
          </div>
        )}
        <div className="line">
          <nav aria-label="Review status">
            {(Object.keys(tabs) as Review[]).map((t) => (
              <button
                key={t}
                onClick={() => switchTab(t)}
                aria-pressed={t === tab}
              >
                {tabs[t]}{" "}
                <span>{changes.filter((c) => c.review === t).length}</span>
              </button>
            ))}
          </nav>
          {demo && (
            <details className="sources">
              <summary>
                <Rss />
                {data.health.length} sources
              </summary>
              <div>
                {data.health.map((h) => (
                  <p key={h.company + h.url}>
                    <b>{h.company}</b>{" "}
                    {h.error || (!h.last ? "Unchecked" : "OK")}
                    <br />
                    Last success · {stamp(h.last)}
                  </p>
                ))}
              </div>
            </details>
          )}
        </div>
        <div className="message" role="status">
          {notice ||
            (demo
              ? "Run a check to uncover a new release from Northline. Leaving this inbox resets the sample."
              : "Review each source before using a match for outreach.")}
        </div>
        <div className="desk">
          <section aria-label="Updates" className="list">
            <div className="tools">
              <label>
                <Search />
                {demo ? (
                  <select
                    value={query}
                    aria-label="Filter by company"
                    onChange={(e) => search(e.target.value)}
                  >
                    <option value="">All companies</option>
                    {data.health.map((h) => (
                      <option key={h.company}>{h.company}</option>
                    ))}
                  </select>
                ) : (
                  <input
                    type="search"
                    value={query}
                    placeholder="Search updates"
                    aria-label="Search updates"
                    onChange={(e) => search(e.target.value)}
                  />
                )}
              </label>
              <button aria-pressed={filter} onClick={() => limit(!filter)}>
                Matches only {filter && <Check />}
              </button>
            </div>
            <div className="items">
              {!rows.length && (
                <div className="empty">
                  {busy
                    ? "Loading…"
                    : query || filter
                      ? "No matching updates. Try another filter."
                      : tab === "inbox"
                        ? enabled
                          ? "Your inbox is clear. Run a check for updates."
                          : "Add an active feed to start checking for updates."
                        : "No updates here yet."}
                </div>
              )}
              {rows.map((item) => (
                <button
                  className="item"
                  key={item.id}
                  aria-pressed={item.id === c.id}
                  onClick={() => {
                    pick(item.id);
                    show(true);
                  }}
                >
                  <span className="meta">
                    <b>{item.company}</b>
                    <small>
                      {demo ? "Sample" : date(item.entry.published)}
                    </small>
                  </span>
                  <strong>{item.entry.title}</strong>
                  <span className="foot">
                    {item.previous ? "Revised" : "New entry"}
                    {matches(item.entry, data.projects).length > 0 && (
                      <em>Portfolio match</em>
                    )}
                    <ArrowRight />
                  </span>
                </button>
              ))}
            </div>
          </section>
          <article ref={detail} tabIndex={-1}>
            <button className="back" onClick={() => show(false)}>
              <ChevronLeft />
              All updates
            </button>
            {c ? (
              <>
                <div className="meta">
                  <b className="eyebrow">{c.company}</b>
                  {demo ? (
                    <small>Sample changelog</small>
                  ) : (
                    <a href={c.entry.url} target="_blank" rel="noreferrer">
                      View source <ArrowUpRight />
                    </a>
                  )}
                </div>
                <h2>{c.entry.title}</h2>
                {!demo && (
                  <small>
                    Published {date(c.entry.published)} · Seen {date(c.seen)}{" "}
                    {issue && "· Stale"}
                  </small>
                )}
                {c.previous && (
                  <div className="before">
                    <b>Previous version</b>
                    <p>
                      {c.previous.title} · {c.previous.summary}
                    </p>
                  </div>
                )}
                <p className="story">
                  {c.entry.summary
                    .replaceAll("&#8230;", "…")
                    .replaceAll("&#8217;", "'")
                    .replaceAll("&#8212;", "—") ||
                    "Open the original source to read this update."}
                </p>
                {results.map((p) => (
                  <div className="match" key={p.name}>
                    <div className="eyebrow">
                      <FileCheck2 />
                      Portfolio match
                    </div>
                    <h3>{p.name}</h3>
                    <p>{p.proof}</p>
                    {p.verification && (
                      <p className="verification">
                        <strong>How I checked it</strong> {p.verification}
                      </p>
                    )}
                    <div className="terms">
                      {p.terms.map((t) => (
                        <span key={t}>{t}</span>
                      ))}
                      {p.link && (
                        <a href={p.link} target="_blank" rel="noreferrer">
                          View example <ArrowUpRight />
                        </a>
                      )}
                    </div>
                  </div>
                ))}
                {!results.length && <p>No terms matched your work samples.</p>}
                <div className="facts">
                  {["Hiring", "Location eligibility", "Pay"].map((t) => (
                    <div key={t}>
                      {t}
                      <b>Unknown</b>
                    </div>
                  ))}
                </div>
                <div className="actions">
                  {tab !== "saved" && (
                    <button
                      className="primary"
                      disabled={busy}
                      onClick={() => move("saved")}
                    >
                      <Bookmark />
                      Save for research
                    </button>
                  )}
                  {tab !== "inbox" && (
                    <button disabled={busy} onClick={() => move("inbox")}>
                      <Undo2 />
                      Restore
                    </button>
                  )}
                  {tab !== "dismissed" && (
                    <button disabled={busy} onClick={() => move("dismissed")}>
                      <Archive />
                      Dismiss
                    </button>
                  )}
                  {tab === "saved" && (
                    <button
                      className="primary"
                      onClick={() => exportBrief(c, data, demo)}
                    >
                      <Download />
                      Export brief
                    </button>
                  )}
                </div>
              </>
            ) : (
              <div className="empty">
                Choose an update to review its evidence.
              </div>
            )}
          </article>
        </div>
      </main>
    </>
  );
}
const root = createRoot(document.getElementById("root")!);
if (import.meta.env.MODE === "workspace") {
  import("./workspace.tsx").then(({ Workspace, FeedManager }) =>
    root.render(
      <Workspace
        feeds={<App Manager={FeedManager} />}
        practice={<Practice feeds={<App sample />} />}
      />,
    ),
  );
} else root.render(<Practice feeds={<App />} />);
