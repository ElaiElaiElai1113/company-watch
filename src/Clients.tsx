import { useState, useEffect, useRef } from "react";
import { ArrowLeft, Plus, Search } from "lucide-react";
import type { Client } from "../server/clients.ts";
import {
  clientRank,
  newProspects,
  clientTotals,
  targets,
  lanes,
  events,
  routes,
  requests,
  services,
  offers,
} from "./clients.ts";
import { request } from "./workspace.tsx";
import "./clients.css";
import { matches } from "./model.ts";

type Desk = {
  projects: { name: string; terms: string[] }[];
  items: Client[];
  suggestions: Client[];
  found: number;
};
const blank: Client = {
  company: "",
  source: "",
  url: "",
  lane: "Buyer",
  need: "",
  published: "",
  referrer: "",
  sample: "",
  budget: "",
  deadline: "",
  fit: "",
  request: "Unknown",
  revision: 0,
  service: "Unmatched",
  route: "Unchecked",
  owner: "",
  permission: "",
  channel: "",
  next: "",
  notes: "",
  events: [],
  paid: "0",
  closed: false,
  draft: "",
};
const searches = [
  [
    "Buyer requests",
    '"looking for a freelance developer" OR "need someone to automate" OR "help finishing my SaaS"',
  ],
  [
    "Agency partners",
    '"agency" ("freelance partners" OR "subcontractors" OR "overflow work") developer',
  ],
  [
    "Workflow problems",
    '("manual data entry" OR "duplicate bookings" OR "integrate our CRM") ("need help" OR "looking for")',
  ],
  ["Open introductions", '"open applications" "remote" developer'],
];
const price = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
});
export function Clients({
  back,
  session,
}: {
  back: () => void;
  session: string;
}) {
  const [code, setCode] = useState(session),
    [desk, setDesk] = useState<Desk>(),
    [pending, wait] = useState(false);
  const [preview, setPreview] = useState<Client[]>([]),
    [edit, setEdit] = useState<Client>();
  const [error, fail] = useState(""),
    [notice, say] = useState(""),
    [filter, choose] = useState(""),
    [now, tick] = useState(Date.now);
  const heading = useRef<HTMLHeadingElement>(null),
    alert = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const timer = setInterval(() => tick(Date.now()), 60000);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    heading.current?.focus();
  }, [!!edit, !!desk]);
  useEffect(() => {
    if (error) alert.current?.focus();
  }, [error]);
  async function run(task: () => Promise<void>) {
    wait(true);
    fail("");
    say("");
    try {
      await task();
    } catch (e) {
      fail(
        e instanceof Error && e.message === "Locked"
          ? "Check the private session code and try again."
          : e instanceof Error
            ? e.message
            : "Unable to load workspace. Try again.",
      );
    } finally {
      wait(false);
    }
  }
  const access = <T,>(data?: unknown) =>
    request<T>("clients", data, [], false, code.trim());
  function start(row: Client) {
    fail("");
    say("");
    setEdit({
      ...row,
      service:
        row.service === "Unmatched" && !row.revision
          ? clientRank(row, Date.now()).service
          : row.service,
    });
  }
  function save(row: Client) {
    void run(async () => {
      if (row.lane === "Referral" && !row.referrer.trim())
        throw Error("Record your existing relationship first.");
      if (
        !["Blocked", "Unchecked"].includes(row.route) &&
        ![row.owner, row.permission, row.channel].every((x) => x.trim())
      )
        throw Error(
          "Add the decision maker, channel and permission evidence first.",
        );
      if (row.published && !(Date.parse(row.published) <= Date.now()))
        throw Error("Check the original publication timestamp and time zone.");
      const data = await access<Desk>({ save: row });
      setDesk(data);
      setEdit(undefined);
      choose("");
      say("Saved in this workspace. No message sent.");
    });
  }
  const rank = (row: Client) => clientRank(row, now);
  const sorted = (rows: Client[]) =>
    [...rows].sort(
      (a, b) =>
        rank(b).score - rank(a).score ||
        Date.parse(b.published || "1970") - Date.parse(a.published || "1970"),
    );
  const rows = desk?.items || [];
  const active = (r: Client) => !r.closed && r.route !== "Blocked";
  const queue = sorted(
    rows.filter((r) =>
      filter === "Closed"
        ? !active(r)
        : active(r) && (!filter || r.lane === filter),
    ),
  );
  const suggestions = newProspects(
    sorted([...preview, ...(desk?.suggestions || [])]),
    rows,
  );
  function line(row: Client, saved: boolean) {
    const score = rank(row);
    return (
      <div className="prospect" key={row.url}>
        <div>
          <small>
            {row.lane} · {row.source} ·{" "}
            {score.freshness === 20
              ? "Within 24h"
              : score.freshness === 15
                ? "Within 72h"
                : row.published
                  ? row.published.slice(0, 10)
                  : "Undated"}
          </small>
          <h3>{row.company}</h3>
          <p>{row.next || row.need}</p>
          <small>
            {row.route} · {row.events.join(" · ") || "Research"}
            {row.closed ? " · Closed" : ""}
          </small>
        </div>
        <div className="clientScore">
          <strong>{score.score}/100</strong>
          {!saved && (
            <a target="_blank" rel="noreferrer" href={row.url}>
              Source
            </a>
          )}
          <button
            disabled={pending}
            onClick={() => start(row)}
            aria-label={(saved ? "Open " : "Review ") + row.company}
          >
            {saved ? "Open" : "Review"}
          </button>
        </div>
      </div>
    );
  }
  return (
    <main className="wrap career clients">
      <button
        disabled={pending}
        onClick={() => {
          if (!edit || window.confirm("Discard unsaved changes and leave?"))
            back();
        }}
      >
        <ArrowLeft /> Employers
      </button>
      <div className="intro">
        <div>
          <div className="eyebrow">Private workspace · Research only</div>
          <h1 ref={heading} tabIndex={-1}>
            {edit ? edit.company || "New prospect" : "Client pipeline"}
          </h1>
          <p>
            {edit
              ? "Review the original request before recording any evidence."
              : "Find paid projects, review invitations and track outcomes by source."}
          </p>
        </div>
        {desk && !edit && (
          <button
            className="primary"
            disabled={pending}
            onClick={() => start(blank)}
          >
            <Plus />
            Add prospect
          </button>
        )}
      </div>
      <div role="status">{pending ? "Working…" : notice}</div>
      {error && (
        <div role="alert" ref={alert} tabIndex={-1} className="warn">
          {error}
        </div>
      )}
      {!desk ? (
        <form
          className="sheet"
          onSubmit={(e) => {
            e.preventDefault();
            void run(async () => setDesk(await access<Desk>()));
          }}
        >
          <h2>Open your private records</h2>
          <p>
            Copy the code from private-session.txt in your workspace folder. It
            changes when the local server restarts.
          </p>
          <label>
            Private session code
            <input
              type="password"
              autoComplete="off"
              required
              value={code}
              onChange={(e) => setCode(e.target.value)}
            />
          </label>
          <button disabled={pending} className="primary">
            Unlock pipeline
          </button>
        </form>
      ) : edit ? (
        <Editor
          projects={desk.projects}
          row={edit}
          change={setEdit}
          pending={pending}
          score={rank(edit)}
          save={save}
          cancel={() => {
            setEdit(undefined);
            fail("");
          }}
        />
      ) : (
        <>
          <div className="mix">
            {lanes.map((l) => (
              <button
                key={l}
                aria-pressed={filter === l}
                onClick={() => choose(filter === l ? "" : l)}
              >
                {l}
                <strong>
                  {rows.filter((r) => active(r) && r.lane === l).length} /{" "}
                  {targets[l]}
                </strong>
              </button>
            ))}
          </div>
          <p className="hint">
            Active prospects against the proposed mix of 30. Choose a category
            to filter. A score ranks commercial evidence only. All contact
            requires separate review.
          </p>
          <div className="clientGrid">
            <section className="sheet">
              <div className="actions">
                <h2>{filter || "Active prospects"}</h2>
                <button onClick={() => choose(filter ? "" : "Closed")}>
                  {filter ? "Show active" : "Closed & blocked"}
                </button>
              </div>
              {queue.length ? (
                queue.map((r) => line(r, true))
              ) : (
                <p>
                  No prospects in this view. Review a suggestion or add a source
                  and the buyer’s request.
                </p>
              )}
            </section>
            <section className="sheet">
              <h2>Discover</h2>
              <p>
                Open a public search for the past three days. Verify the
                original date, budget and invitation.
              </p>
              {searches.map(([title, q]) => (
                <a
                  key={title}
                  href={
                    "https://www.google.com/search?tbs=qdr:d3&q=" +
                    encodeURIComponent(q)
                  }
                  target="_blank"
                  rel="noreferrer"
                >
                  <Search size={16} />
                  {title}
                </a>
              ))}
              <p>
                For referrals, use Add prospect and choose Referral. Check your
                relationship and permission first.
              </p>
              <label>
                Preview research file
                <input
                  disabled={pending}
                  type="file"
                  accept=".json"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    e.target.value = "";
                    if (!file) return;
                    setPreview([]);
                    void run(async () => {
                      if (file.size > 2000000)
                        throw Error(
                          "Choose a client-research/1 file under 2 MB.",
                        );
                      let obj;
                      try {
                        obj = JSON.parse(await file.text());
                      } catch {
                        throw Error("Choose a readable JSON file.");
                      }
                      const results = await access<Client[]>({ preview: obj });
                      setPreview(results);
                      say(
                        results.length +
                          " records previewed. Choose Review to inspect each one.",
                      );
                    });
                  }}
                />
              </label>
              <p className="hint">
                Use a client-research/1 file from the discovery skill. Feed
                suggestions use the last local check and may show an update date
                or publisher. Confirm the buyer.
              </p>
              <button
                disabled={pending}
                onClick={() =>
                  void run(async () => {
                    setDesk(await access<Desk>());
                    say("Reloaded saved records and feed suggestions.");
                  })
                }
              >
                Reload local results
              </button>
              {desk.found > 100 && (
                <p>Showing the top 100 of {desk.found} feed matches.</p>
              )}
              {suggestions.length ? (
                suggestions.map((r) => line(r, false))
              ) : (
                <p>
                  No new suggestions. Run a check from Feed inbox or preview a
                  research file.
                </p>
              )}
            </section>
          </div>
          {rows.length > 0 && (
            <section className="sheet outcomes">
              <h2>Results by source</h2>
              <p>
                Includes closed prospects. Only recorded milestones count.
                Revenue includes collected USD once per prospect.
              </p>
              {clientTotals(rows).map((g) => (
                <div className="prospect" key={g.source}>
                  <div>
                    <h3>
                      {g.source} · {g.total}
                    </h3>
                    <p>
                      {events.map((e) => e + " " + g.counts[e]).join(" · ")}
                    </p>
                  </div>
                  <strong>{price.format(g.cents / 100)}</strong>
                </div>
              ))}
            </section>
          )}
        </>
      )}
    </main>
  );
}
type TextKey = {
  [K in keyof Client]: Client[K] extends string ? K : never;
}[keyof Client];
function Editor({
  projects,
  row,
  change,
  save,
  cancel,
  pending,
  score,
}: {
  projects: Desk["projects"];
  row: Client;
  change: (r: Client) => void;
  save: (r: Client) => void;
  cancel: () => void;
  pending: boolean;
  score: ReturnType<typeof clientRank>;
}) {
  const suggested = matches(
    { key: "", url: row.url, title: row.need, summary: "", published: null },
    projects.map((p) => ({ ...p, proof: "" })),
  )[0];
  function field(k: TextKey, name: string, options?: readonly string[]) {
    const value = row[k],
      update = (v: string) => change({ ...row, [k]: v });
    return (
      <label>
        {name}
        {options ? (
          <select value={value} onChange={(e) => update(e.target.value)}>
            {options.map((o) => (
              <option key={o}>{o}</option>
            ))}
          </select>
        ) : ["need", "draft", "notes"].includes(k) ? (
          <textarea
            maxLength={k === "draft" ? 3000 : 900}
            required={k === "need"}
            value={value}
            onChange={(e) =>
              update(
                k === "draft"
                  ? e.target.value
                  : e.target.value.replace(/\s+/g, " "),
              )
            }
          />
        ) : (
          <input
            type={k === "url" ? "url" : "text"}
            readOnly={!!row.revision && ["company", "url"].includes(k)}
            maxLength={
              k === "url" ? 2048 : ["company", "source"].includes(k) ? 120 : 900
            }
            required={["company", "source", "url", "paid"].includes(k)}
            value={value}
            onChange={(e) => update(e.target.value)}
          />
        )}
      </label>
    );
  }
  return (
    <form
      autoComplete="off"
      onSubmit={(e) => {
        e.preventDefault();
        save(row);
      }}
    >
      <fieldset className="clientGrid" disabled={pending}>
        <section className="sheet">
          <h2>Project evidence</h2>
          {field("company", "Buyer or agency")}
          {field("source", "Source name")}
          {field("url", "Public HTTPS source")}
          {row.revision > 0 && (
            <a href={row.url} target="_blank" rel="noreferrer">
              Open source
            </a>
          )}
          {field("lane", "Category", lanes)}
          {row.lane === "Referral" &&
            field("referrer", "Referrer and existing relationship")}
          {field(
            "published",
            "Original timestamp with zone, e.g. 2026-12-01T08:00:00Z",
          )}
          {field("need", "Buyer’s request")}
          {field("request", "Verified need", requests)}
          {field("budget", "Confirmed budget evidence")}
          {field("deadline", "Urgency or deadline evidence")}
          {field("service", "Service", services)}
          {row.service === "Unmatched" && score.service !== "Unmatched" && (
            <button
              type="button"
              onClick={() => change({ ...row, service: score.service })}
            >
              Use suggested service � {score.service}
            </button>
          )}
          {row.service !== "Unmatched" && (
            <p className="offer">
              {offers[row.service][1]} <strong>{offers[row.service][0]}</strong>{" "}
              USD test range. Confirm scope and minimum before quoting.
            </p>
          )}
          {field("fit", "Relevant contribution")}
          {field("sample", "Work sample to verify")}
          {suggested && !row.sample && (
            <button
              type="button"
              onClick={() => change({ ...row, sample: suggested.name })}
            >
              Check {suggested.name} � {suggested.terms.join(", ")}
            </button>
          )}
          <div className="offer">
            <strong>Intent {score.score}/100</strong>
            <p>
              Need {score.need} · recency {score.freshness} · fit {score.fit} ·
              budget {score.budget} · urgency {score.urgency}
            </p>
          </div>
        </section>
        <section className="sheet">
          <h2>Contact review</h2>
          <p>
            Check history, opt-outs, location, pay and channel rules
            independently. An invitation or a high score never authorizes
            contact.
          </p>
          {field("owner", "Decision maker and remit")}
          {field("channel", "Required channel")}
          {field("permission", "Invitation and evidence")}
          {field("route", "Route evidence", routes)}
          {field("next", "Next research step")}
          {field("draft", "Private notes for a proposal")}
          <p className="hint">
            After review, outline one deliverable, relevant proof and one
            question. Keep referral requests separate. No sending or scheduling.
          </p>
          <h2>Outcomes</h2>
          <p>
            Check only observed milestones. Keep a dated reference in the
            evidence notes.
          </p>
          {events.map((e) => (
            <label key={e} className="choice">
              <input
                type="checkbox"
                checked={row.events.includes(e)}
                onChange={(v) =>
                  change({
                    ...row,
                    events: v.target.checked
                      ? [...row.events, e]
                      : row.events.filter((x) => x !== e),
                  })
                }
              />
              {e}
            </label>
          ))}
          {field("paid", "Collected USD")}
          {field("notes", "Evidence notes")}
          <label className="choice">
            <input
              type="checkbox"
              checked={row.closed}
              onChange={(e) => change({ ...row, closed: e.target.checked })}
            />
            Closed
          </label>
          <div className="actions">
            <button className="primary">Save prospect</button>
            <button type="button" onClick={cancel}>
              Cancel
            </button>
          </div>
        </section>
      </fieldset>
    </form>
  );
}
