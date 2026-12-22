import { Clients } from "./Clients.tsx";
import { JobSearch } from "./Discovery.tsx";
import type { Discovery } from "../server/jobicy.ts";
import type { Filters } from "./jobicy.ts";
import { Contacts } from "./Contacts.tsx";
import { useState, useEffect, useRef, type ReactNode } from "react";
import {
  Radar,
  Plus,
  Upload,
  ArrowUpRight,
  Search,
  ArrowLeft,
  ArrowRight,
  Building2,
  NotebookPen,
} from "lucide-react";
import type { Lead, Preview } from "../server/leads.ts";
import "./workspace.css";
import type { State } from "./model.ts";
type Report = Preview & { existing: boolean[] };
import { Screening } from "./Screening.tsx";
import { Setup } from "./Setup.tsx";
import type { SavedProfile } from "../server/profile.ts";
import type { Policy } from "../server/screen.ts";
type Result = {
  items: Lead[];
  added: number;
  policy: Policy;
  profileRevision: number;
  hasProfile: boolean;
};
export async function request<T = Result>(
  op: string,
  data?: unknown,
  selected?: number[],
  group = false,
  secret?: string,
): Promise<T> {
  const response = await fetch("/api/workspace", {
    method: "POST",
    headers: {
      "X-Watch-Action": "1",
      ...(secret ? { "X-Private-Session": secret } : {}),
      "X-Workspace": document.documentElement.dataset.token!,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ op, data, selected, group }),
  });
  if (response.status === 401) throw Error("Locked");
  if (response.status === 423)
    throw Error(
      "Restored workspace. Contact review and writing are paused. Stop the workspace and choose Reconcile in the desktop window.",
    );
  if (op === "clients" && response.status === 409)
    throw Error(
      "This buyer or source may already exist, or another edit was saved. Copy your notes and reload local results.",
    );
  if (op === "clients" && response.status === 400)
    throw Error(
      "Check the research format, public HTTPS source, paused domains, timestamp and USD amount (up to two decimals).",
    );
  if (op === "feed" && !response.ok)
    throw Error(
      response.status === 422
        ? "This feed is already on your list."
        : response.status === 400
          ? "Use a company name and a public HTTPS URL without credentials. Check for paused domains."
          : "Could not update feeds. Finish any check, then reload and retry.",
    );
  if (!response.ok)
    throw Error(
      response.status === 409
        ? "Another edit was saved. Copy your changes and reload."
        : op === "profile" && response.status === 400
          ? "Check the time zone, currency, minimum and public HTTPS links. Keep each field on one line."
          : op === "discover" && response.status === 400
            ? "Check the filters. Use lowercase industry and region slugs, and public keywords of two or more characters."
            : op === "contacts" && response.status === 400
              ? "Check dates, aliases, domain and published destination. Use HTTPS for official links."
              : response.status === 400
                ? "Check the report, dates and public HTTPS links. Paused sources cannot be added."
                : "Workspace unavailable. Check the server and try again.",
    );
  return response.json();
}
const when = (v?: string | null) => v?.slice(0, 10) || "Undated";
export function FeedManager({
  health,
  busy,
  pending,
  update,
}: {
  health: State["health"];
  busy: boolean;
  pending: (value: boolean) => void;
  update: (state: State) => void;
}) {
  const [expanded, expand] = useState(!health.length);
  const [company, name] = useState("");
  const [url, address] = useState("");
  const [error, fail] = useState("");
  const [notice, say] = useState("");
  const count = health.filter((h) => !h.paused).length;
  async function edit(remove?: string) {
    pending(true);
    expand(true);
    fail("");
    say("");
    try {
      update(
        await request<State>(
          "feed",
          remove
            ? { operation: "remove", url: remove }
            : { operation: "add", company, url },
        ),
      );
      if (!remove) {
        name("");
        address("");
      }
      say(
        remove
          ? "Feed removed. Add the same URL to restore its history."
          : "Feed added locally.",
      );
    } catch (err) {
      fail(
        err instanceof Error
          ? err.message
          : "Check your connection to the workspace.",
      );
    } finally {
      pending(false);
    }
  }
  return (
    <details
      className="career feed-manager"
      open={expanded}
      onToggle={(e) => expand(e.currentTarget.open)}
    >
      <summary>
        <Plus /> Add or manage feeds <span>{count} active</span>
      </summary>
      <div className="sheet">
        <p>
          Use public RSS or Atom feeds that allow polling. Leave out secrets.
          Run check requests all active feeds, with up to three attempts each.
        </p>
        <form
          autoComplete="off"
          onSubmit={(event) => {
            event.preventDefault();
            void edit();
          }}
        >
          <label>
            Company name
            <input
              required
              maxLength={120}
              value={company}
              disabled={busy}
              onChange={(e) => name(e.target.value)}
            />
          </label>
          <label>
            Public feed URL
            <input
              type="url"
              required
              maxLength={2048}
              placeholder="https://example.org/feed.xml"
              value={url}
              disabled={busy}
              onChange={(e) => address(e.target.value)}
            />
          </label>
          <button type="submit" disabled={busy}>
            Add feed
          </button>
        </form>
        {error && <p role="alert">{error}</p>}
        {notice && <p role="status">{notice}</p>}
        {health.some((h) => h.removable) && (
          <small>
            Removing a feed hides its updates and saved briefs. Add it again to
            restore them.
          </small>
        )}
        {health.map((h) => (
          <div className="feed-row" key={h.url}>
            <div>
              <strong>{h.company}</strong> ·{" "}
              {h.paused ? "Paused" : h.error || (h.last ? "OK" : "Unchecked")}
              <p>{h.url}</p>
              <small>
                Last success ·{" "}
                {h.last ? new Date(h.last).toLocaleString() : "Never"}
                {!h.removable && " · Managed in config.json"}
              </small>
            </div>
            {h.removable && (
              <button
                disabled={busy}
                aria-label={"Remove " + h.company + " feed"}
                onClick={() => edit(h.url)}
              >
                Remove
              </button>
            )}
          </div>
        ))}
      </div>
    </details>
  );
}
function Starter({
  open,
  known,
}: {
  open: (v: string) => void;
  known: boolean;
}) {
  return (
    <div className="starter">
      <div>
        <div className="eyebrow">
          <NotebookPen /> First steps
        </div>
        <h2>
          {known
            ? "Find your first employer."
            : "Where would you like to start?"}
        </h2>
        <p>
          {known
            ? "Your profile is saved. Add a company or use Find jobs to preview a public search."
            : "Try a practice case, set search preferences or add a company directly. No résumé or AI needed. Saved records live in your workspace folder on this computer."}
        </p>
        <div className="actions">
          <button
            className={known ? "" : "primary"}
            onClick={() => open("profile")}
          >
            {known ? "Resume setup" : "Start my search"} <ArrowRight />
          </button>
          <button onClick={() => open("practice")}>
            Practice with a sample
          </button>
          <button onClick={() => open("existing")}>
            Open existing workspace
          </button>
          <button
            className={known ? "primary" : ""}
            onClick={() => open("add")}
          >
            Add your first company <ArrowRight />
          </button>
        </div>
      </div>
      <ol>
        {[
          "Save an official job or invitation",
          "Check the evidence and contact history",
          "Write and save an unsent message",
        ].map((x) => (
          <li key={x}>{x}</li>
        ))}
      </ol>
    </div>
  );
}
export function Workspace({
  feeds,
  practice,
}: {
  feeds: ReactNode;
  practice: ReactNode;
}) {
  const [items, set] = useState<Lead[]>([]),
    [panel, open] = useState(""),
    [active, select] = useState(""),
    [archived, archive] = useState(false),
    [search, find] = useState("");
  const [busy, wait] = useState(true),
    [error, fail] = useState(""),
    [notice, say] = useState(""),
    [loaded, ready] = useState(false);
  const [report, show] = useState<Report>(),
    [selected, pick] = useState<number[]>([]);
  const [discovery, health] = useState<Discovery>();
  const [group, confirmGroup] = useState(false);
  const [policy, configure] = useState<Policy>();
  const [hasProfile, exists] = useState(false),
    [profileRevision, revision] = useState(0),
    [saved, remember] = useState<SavedProfile>();
  const session = useRef("");
  function accept(data: Result) {
    set(data.items);
    configure(data.policy);
    exists(data.hasProfile);
    revision(data.profileRevision);
  }
  const source = useRef<unknown>(null);
  const area = useRef<HTMLHeadingElement>(null);
  const feedback = useRef<HTMLDivElement>(null);
  const employerSearch = useRef<HTMLInputElement>(null);
  const focusAfterSave = useRef(false);
  // An animation frame can run before React mounts the list after a save.
  useEffect(() => {
    if (!busy && !panel && focusAfterSave.current) {
      focusAfterSave.current = false;
      employerSearch.current?.focus();
    }
  }, [busy, panel, items]);
  useEffect(() => {
    if (error) feedback.current?.focus();
  }, [error]);
  async function run(job: () => Promise<void>) {
    wait(true);
    fail("");
    say("");
    try {
      await job();
    } catch (e) {
      fail(
        e instanceof TypeError
          ? "Connection lost. Try again."
          : e instanceof Error
            ? e.message
            : "Please try again.",
      );
    } finally {
      wait(false);
    }
  }
  function reload() {
    void run(async () => {
      accept(await request("list", undefined, [], false, session.current));
      ready(true);
    });
  }
  useEffect(reload, []);
  useEffect(() => {
    if (panel) area.current?.focus();
  }, [panel, active]);
  function navigate(v: string) {
    open(v);
    fail("");
    say("");
    show(undefined);
    source.current = null;
  }
  function searchJobs(query?: Filters) {
    void run(async () => {
      const result = await request<Discovery>("discover", query);
      health(result);
      if (!result.report) return;
      const p = result.report;
      source.current = {
        checked: p.checked,
        failures: p.partial ? { incomplete: true } : {},
        results: p.rows.map((e) => ({
          company: e.company,
          title: e.title,
          url: e.url,
          portal: e.provider,
          posted_date: e.published,
          expires: e.expires,
          jobicyId: e.jobicyId,
        })),
      };
      show(p);
      pick([]);
      confirmGroup(false);
      // Existing imports may now have a provider deadline, even if the
      // user never selects a new listing.
      accept(await request("list", undefined, [], false, session.current));
    });
  }
  function save(op: string, data: unknown) {
    void run(async () => {
      const result = await request(op, data, selected, group, session.current);
      accept(result);
      if (op === "review") {
        select((data as Lead).id);
        say("Review saved. Check the decision below.");
      } else if (op !== "edit") {
        archive(false);
        find("");
        select(result.items[0]?.id ?? "");
        navigate("");
        say(
          result.added
            ? result.added +
                " added for research. Open a result to check the evidence."
            : "Already saved. Check dismissed items too.",
        );
        focusAfterSave.current = true;
      } else {
        const updated = result.items.find((x) => x.id === (data as Lead).id)!;
        if (updated.dismissed !== archived) {
          navigate("");
          say(
            updated.dismissed
              ? "Moved to Dismissed. Restore it there."
              : "Restored to Research.",
          );
        } else say("Saved locally.");
      }
    });
  }
  const expired = (e: Lead) =>
    !!e.expires && Date.parse(e.expires) <= Date.now();
  const inactive = (e: Lead) => e.dismissed || expired(e);
  const filtered = items.filter(
    (e) =>
      inactive(e) === archived &&
      [e.company, e.title, e.note]
        .join(" ")
        .toLowerCase()
        .includes(search.toLowerCase()),
  );
  filtered.sort(
    (a, b) =>
      (b.decision?.preferred ?? -1) - (a.decision?.preferred ?? -1) ||
      (b.decision?.score ?? -1) - (a.decision?.score ?? -1),
  );
  const groups = new Map<string, Lead[]>();
  for (const e of filtered)
    groups.set(e.group ?? e.id, [...(groups.get(e.group ?? e.id) || []), e]);
  const current = filtered.find((e) => e.id === active) ?? filtered[0];
  const toolbar = (
    <div className="actions">
      <button disabled={busy} onClick={() => navigate("profile")}>
        <NotebookPen />
        My profile
      </button>
      {items.length > 0 && (
        <button disabled={busy} onClick={() => navigate("practice")}>
          Practice with a sample
        </button>
      )}
      <button
        disabled={busy}
        onClick={() => {
          navigate("discover");
          health(undefined);
          searchJobs();
        }}
      >
        <Search /> Find jobs
      </button>
      <button disabled={busy} onClick={() => navigate("clients")}>
        <Search />
        Find clients
      </button>
      <button onClick={() => navigate("import")} disabled={busy}>
        <Upload /> Import report
      </button>
      <button
        className="primary"
        onClick={() => navigate("add")}
        disabled={busy}
      >
        <Plus /> Add company
      </button>
    </div>
  );
  if (panel === "clients")
    return <Clients session={session.current} back={() => navigate("")} />;
  if (panel === "practice")
    return (
      <>
        <button className="feedreturn" onClick={() => navigate("")}>
          <ArrowLeft />
          Return to private workspace
        </button>
        {practice}
      </>
    );
  if (panel === "feeds")
    return (
      <>
        <button className="feedreturn" onClick={() => navigate("")}>
          <ArrowLeft /> Employers
        </button>
        {feeds}
      </>
    );
  return (
    <>
      <header>
        <div className="wrap bar">
          <div className="brand">
            <Radar />
            Company Watch
          </div>
          {panel !== "profile" && (
            <button disabled={busy} onClick={() => navigate("feeds")}>
              Feed inbox <ArrowRight />
            </button>
          )}
        </div>
      </header>
      <main className={"wrap career " + (panel === "detail" ? "reading" : "")}>
        <div className="intro">
          <div>
            <div className="eyebrow">Private workspace</div>
            <h1>{panel === "profile" ? "My profile" : "Employers"}</h1>
            <p>
              {panel === "profile"
                ? "Set your requirements and collect examples of your work."
                : "Keep track of opportunities and the evidence behind them."}
            </p>
          </div>
          {!panel || panel === "detail" ? toolbar : null}
        </div>
        {panel && panel !== "profile" && (
          <button
            className="quiet"
            disabled={busy}
            onClick={() => navigate("")}
          >
            <ArrowLeft /> Back to employers
          </button>
        )}
        <div role="status" className="message">
          {busy ? "Working…" : notice || "Research only · Nothing is sent."}
        </div>
        {error && (
          <div role="alert" className="warn" ref={feedback} tabIndex={-1}>
            {error}
            {!loaded && <button onClick={reload}>Retry</button>}
          </div>
        )}
        {loaded &&
          (panel === "profile" && policy ? (
            <Setup
              policy={policy}
              known={hasProfile}
              code={session.current}
              onExit={() => navigate("")}
              onSaved={async (item, code) => {
                session.current = code;
                remember(item);
                accept(await request("list", undefined, [], false, code));
                navigate("");
                say(
                  "Profile open · Check your preferences against each employer’s evidence.",
                );
              }}
            />
          ) : panel === "existing" ? (
            <section className="sheet">
              <h2 tabIndex={-1} ref={area}>
                Open existing workspace
              </h2>
              <p>
                This window uses the workspace selected at startup. Check the
                feed inbox for earlier research. To switch folders, save, stop
                the workspace in the desktop window and use Choose folder before
                starting again. From source, restart with WATCH_HOME set to that
                folder. No records are merged.
              </p>
              <button className="primary" onClick={() => navigate("feeds")}>
                Open feed inbox
              </button>
              <button
                onClick={() => {
                  navigate("");
                  reload();
                }}
              >
                Reload this workspace
              </button>
            </section>
          ) : panel === "add" ? (
            <form
              className="sheet"
              onSubmit={(ev) => {
                ev.preventDefault();
                const form = new FormData(ev.currentTarget);
                save(
                  "manual",
                  Object.fromEntries([...form].filter(([, v]) => v)),
                );
              }}
            >
              <h2 tabIndex={-1} ref={area}>
                Add a company
              </h2>
              <label>
                Company name
                <input name="company" required maxLength={220} />
              </label>
              <label>
                Public page
                <input
                  name="url"
                  type="url"
                  placeholder="https://example.org/careers"
                  required
                />
              </label>
              <label>
                What did you find?
                <select name="kind" aria-describedby="kind-help">
                  {["Company", "Vacancy", "Invitation", "News"].map((x) => (
                    <option key={x}>{x}</option>
                  ))}
                </select>
              </label>
              <small id="kind-help">
                Choose Invitation only when the employer explicitly welcomes
                introductions. Company pages and news alone are for research.
              </small>
              <label>
                Title (optional)
                <input name="title" maxLength={220} />
              </label>
              <label>
                Published (optional)
                <input type="date" name="published" />
              </label>
              <button disabled={busy} className="primary">
                Save company
              </button>
            </form>
          ) : panel === "import" || panel === "discover" ? (
            <section className="sheet">
              <h2 tabIndex={-1} ref={area}>
                {panel === "discover"
                  ? "Find jobs on Jobicy"
                  : "Import a report"}
              </h2>
              {panel === "discover" ? (
                <JobSearch
                  state={discovery}
                  profession={saved?.profile.profession}
                  stage={saved?.profile.stage}
                  engagement={saved?.profile.preferences.engagement.value}
                  locked={hasProfile && !saved}
                  busy={busy}
                  search={searchJobs}
                  navigate={navigate}
                />
              ) : (
                <>
                  <p>
                    Preview Jobicy listings in a local JSON report. Only
                    selected references are saved.
                  </p>
                  <label>
                    Report file
                    <input
                      disabled={busy}
                      type="file"
                      accept=".json"
                      onChange={(ev) => {
                        const file = ev.target.files?.[0];
                        ev.target.value = "";
                        show(undefined);
                        if (!file) return;
                        void run(async () => {
                          if (file.size > 10_000_000)
                            throw Error("Choose a file under 10 MB.");
                          try {
                            source.current = JSON.parse(
                              new TextDecoder("utf-8", { fatal: true }).decode(
                                await file.arrayBuffer(),
                              ),
                            );
                          } catch {
                            throw Error("Choose a valid UTF-8 JSON file.");
                          }
                          const p = await request<Report>(
                            "preview",
                            source.current,
                          );
                          show(p);
                          confirmGroup(false);
                          pick([]);
                        });
                      }}
                    />
                  </label>
                </>
              )}
              {report && (
                <>
                  <b>
                    Checked {when(report.checked)}{" "}
                    {report.partial && " · Partial coverage"}
                  </b>
                  <p>
                    {Object.entries(report.skips)
                      .map(([key, n]) => key + " " + n)
                      .join(" · ")}{" "}
                    · already saved {report.existing.filter(Boolean).length}
                  </p>
                  {!report.rows.length && (
                    <div className="query">
                      <p aria-live="polite">
                        No listings to import. Check the filters or save an
                        official page for research.
                      </p>
                      <button disabled={busy} onClick={() => navigate("add")}>
                        Add a company manually
                      </button>
                    </div>
                  )}
                  {report.rows.map((e, i) => (
                    <div key={i}>
                      <label className="choice">
                        <input
                          type="checkbox"
                          disabled={report.existing[i] || busy}
                          checked={selected.includes(i)}
                          onChange={(ev) => {
                            confirmGroup(false);
                            return pick(
                              ev.target.checked
                                ? [...selected, i]
                                : selected.filter((j) => j !== i),
                            );
                          }}
                        />
                        <span>
                          {e.company} · {e.title}
                          <br />
                          <small>
                            Jobicy · {when(e.published)}{" "}
                            {report.existing[i] ? " · Already saved" : ""}
                          </small>
                        </span>
                      </label>
                      <a href={e.url} target="_blank" rel="noreferrer">
                        {e.url}
                        <ArrowUpRight />
                      </a>
                    </div>
                  ))}
                  {selected.length > 1 &&
                    new Set(selected.map((i) => report.rows[i].company))
                      .size === 1 && (
                      <label className="choice">
                        <input
                          type="checkbox"
                          checked={group}
                          onChange={(ev) => confirmGroup(ev.target.checked)}
                        />{" "}
                        I verified these listings belong to the same employer.
                        Group them.
                      </label>
                    )}
                  <button
                    disabled={busy || !selected.length}
                    onClick={() => save("commit", source.current)}
                    className="primary importSelection"
                  >
                    Import selected ({selected.length})
                  </button>
                </>
              )}
            </section>
          ) : !items.length ? (
            <Starter open={navigate} known={hasProfile} />
          ) : (
            <>
              <div className="line">
                <nav>
                  {[false, true].map((flag) => (
                    <button
                      key={String(flag)}
                      aria-pressed={archived === flag}
                      onClick={() => {
                        archive(flag);
                        navigate("");
                      }}
                    >
                      {flag ? "Dismissed" : "Research"}{" "}
                      <span>
                        {items.filter((e) => inactive(e) === flag).length}
                      </span>
                    </button>
                  ))}
                </nav>
                <small>Only confirmed listings are grouped</small>
              </div>
              <div className="desk">
                <section className="list">
                  <div className="tools">
                    <label>
                      <Search />
                      <input
                        type="search"
                        ref={employerSearch}
                        placeholder="Search employers"
                        aria-label="Search employers"
                        value={search}
                        onChange={(e) => find(e.target.value)}
                      />
                    </label>
                  </div>
                  <div className="items">
                    {!filtered.length && (
                      <div className="empty">
                        <p aria-live="polite">
                          {search
                            ? "No matching employers."
                            : "No employers here. Try another filter."}
                        </p>
                        {search && (
                          <button
                            onClick={() => {
                              find("");
                              employerSearch.current?.focus();
                            }}
                          >
                            Clear search
                          </button>
                        )}
                      </div>
                    )}
                    {[...groups].map(([name, entries]) => (
                      <div key={name}>
                        <div className="group">
                          <Building2 />
                          {entries[0].company}
                        </div>
                        {entries.map((e) => (
                          <button
                            key={e.id}
                            className="item"
                            aria-pressed={e === current}
                            onClick={() => {
                              select(e.id);
                              navigate("detail");
                            }}
                          >
                            <span className="sr-only">{e.company} · </span>
                            <strong>{e.title || e.kind}</strong>
                            {e.decision?.status !== "Research" && (
                              <small>
                                {e.decision?.status}{" "}
                                {e.decision?.score != null
                                  ? "· " + e.decision.score + "/100"
                                  : ""}
                              </small>
                            )}
                            <span className="foot">
                              {e.provider} · {when(e.published)}
                              {expired(e) ? " · Expired" : ""}
                              <ArrowRight />
                            </span>
                          </button>
                        ))}
                      </div>
                    ))}
                  </div>
                </section>
                {current && (
                  <article key={current.id}>
                    <div className="eyebrow">
                      {current.kind} · {current.decision?.status}
                    </div>
                    <h2 tabIndex={-1} ref={area}>
                      {current.company}
                    </h2>
                    {current.title && <h3>{current.title}</h3>}
                    <a href={current.url} target="_blank" rel="noreferrer">
                      {current.provider === "Jobicy"
                        ? "Jobicy"
                        : "Original page"}{" "}
                      · {new URL(current.url).hostname}
                      <ArrowUpRight />
                    </a>
                    <small>
                      {current.published
                        ? "Published " + when(current.published)
                        : "Publication date unknown"}{" "}
                      · Recorded {when(current.checked)}
                    </small>
                    {expired(current) && (
                      <strong>Expired · unavailable on Jobicy</strong>
                    )}
                    {policy && (
                      <Screening
                        locked={profileRevision > 0 && !policy.guided}
                        unlock={() => navigate("profile")}
                        examples={saved?.profile.examples}
                        lead={current}
                        policy={policy}
                        busy={busy}
                        save={save}
                      />
                    )}
                    {policy && (
                      <Contacts
                        key={current.version}
                        lead={current}
                        zone={policy.timeZone}
                        busy={busy}
                      />
                    )}
                    <form
                      onSubmit={(ev) => {
                        ev.preventDefault();
                        const form = new FormData(ev.currentTarget);
                        save("edit", {
                          ...current,
                          note: form.get("note"),
                          dismissed:
                            (ev.nativeEvent as SubmitEvent).submitter?.id ===
                            "archive"
                              ? !archived
                              : archived,
                        });
                      }}
                    >
                      <label>
                        Next check
                        <textarea
                          maxLength={1500}
                          name="note"
                          defaultValue={current.note}
                          placeholder="Confirm the official hiring instructions"
                        />
                      </label>
                      <div className="actions">
                        <button className="primary" disabled={busy}>
                          Save note
                        </button>
                        <button
                          disabled={busy || expired(current)}
                          id="archive"
                        >
                          {archived ? "Restore" : "Dismiss"}
                        </button>
                      </div>
                    </form>
                  </article>
                )}
              </div>
            </>
          ))}
      </main>
    </>
  );
}
