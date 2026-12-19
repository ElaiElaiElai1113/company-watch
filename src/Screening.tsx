import { useEffect, useRef } from "react";
import type { Lead } from "../server/leads.ts";
import type { Policy, Evidence } from "../server/screen.ts";
import type { Profile } from "../server/profile.ts";
import { keys, criteria } from "./profile.ts";
const weights = [
  "Skills · 30%",
  "Experience · 25%",
  "Working style · 15%",
  "Career goals · 30%",
];
function today(zone: string) {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: zone }).format(
    new Date(),
  );
}
export function Screening({
  locked,
  unlock,
  examples,
  lead,
  policy,
  busy,
  save,
}: {
  locked: boolean;
  unlock: () => void;
  examples?: Profile["examples"];
  lead: Lead;
  policy: Policy;
  busy: boolean;
  save: (op: string, data: unknown) => void;
}) {
  const latest = lead.reviews?.[0],
    changed = (latest?.profileRevision ?? 0) !== (policy.guided?.revision ?? 0),
    v = latest?.facts,
    d = lead.decision;
  const preferences = policy.guided?.preferences;
  const decision = useRef<HTMLDivElement>(null);
  const lastReview = useRef(latest?.revision);
  useEffect(() => {
    if (lastReview.current !== latest?.revision) decision.current?.focus();
    lastReview.current = latest?.revision;
  }, [latest?.revision]);
  const target = policy.guided?.locked ? undefined : preferences?.pay;
  const check = (
    name: "guard" | "open" | "location" | "requirements",
    label: string,
  ) => (
    <label>
      {label}
      <select
        name={name}
        defaultValue={changed ? "Unknown" : (v?.[name] ?? "Unknown")}
      >
        {["Unknown", "Yes", "No"].map((opt) => (
          <option key={opt}>{opt}</option>
        ))}
      </select>
    </label>
  );
  const input = (
    name: keyof Evidence,
    label: string,
    type = "text",
    required = false,
    value?: string,
  ) => (
    <label>
      {label}
      <input
        name={name}
        type={type}
        maxLength={type === "url" ? 2048 : 900}
        required={required}
        defaultValue={
          value ??
          (changed && name.startsWith("fx") ? "" : String(v?.[name] ?? ""))
        }
      />
    </label>
  );
  if (!["Vacancy", "Invitation"].includes(lead.kind))
    return (
      <p className="decision">
        Research only. Add a separate vacancy or explicit invitation to verify
        hiring.
      </p>
    );
  return (
    <section className="screen">
      <div className="decision" aria-live="polite" tabIndex={-1} ref={decision}>
        <strong>
          {d?.status}
          {d?.score != null ? " · Fit " + d.score + "/100" : ""}
        </strong>
        <p>{d?.reasons.join(" · ")}</p>
        {d?.rate && <p>{d.rate}</p>}
        {d && ["Invited", "Qualified", "Exploratory"].includes(d.status) && (
          <p>
            Next, open Route &amp; contact history to check how the employer
            accepts inquiries and whether you’ve already been in touch.
          </p>
        )}
        {v?.fit && d?.score != null && (
          <small>
            {weights.map((weight, i) => weight + " × " + v.fit![i]).join(" + ")}
            <br />
            {v.fitProof}
          </small>
        )}
        {latest && (
          <>
            <p>
              Reviewed {v?.checked} · {policy.timeZone}
            </p>
            <a target="_blank" rel="noreferrer" href={v?.official}>
              Evidence · {new URL(latest.facts.official).hostname}
            </a>
            <p>{v?.excerpt}</p>
          </>
        )}
        {policy.gate && latest && lead.kind === "Vacancy" && (
          <details>
            <summary>Private gate reference</summary>
            <p>{policy.gate}</p>
            <code>{latest.digest}</code>
          </details>
        )}
      </div>
      {locked ? (
        <button onClick={unlock}>Unlock my profile to review evidence</button>
      ) : (
        <details>
          <summary>Review evidence</summary>
          <form
            key={(latest?.digest ?? "") + ":" + (policy.guided?.revision ?? 0)}
            onSubmit={(ev) => {
              ev.preventDefault();
              const form = new FormData(ev.currentTarget);
              const facts = Object.fromEntries(form);
              const fit = form.getAll("score").map(Number);
              const matches = keys
                .filter((k) => form.has(k + "Match"))
                .map((k) => [k, form.get(k + "Match")]);
              save("review", {
                profileRevision: policy.guided?.revision,
                id: lead.id,
                version: lead.version,
                facts: {
                  ...facts,
                  matches: matches.length
                    ? Object.fromEntries(matches)
                    : undefined,
                  fit: facts.fitProof ? fit : undefined,
                },
              });
            }}
          >
            <p>Check the original in full. Keep any uncertainty visible.</p>
            {input(
              "official",
              "Official HTTPS source",
              "url",
              true,
              v?.official ?? (lead.provider === "Manual" ? lead.url : ""),
            )}
            {input("excerpt", "Supporting evidence and gaps", "text", true)}
            {input(
              "checked",
              "Date checked · " + policy.timeZone,
              "date",
              true,
              v?.checked ?? today(policy.timeZone),
            )}
            {input(
              "deadline",
              "Deadline if known · ISO with zone, e.g. 2030-12-01T18:00Z",
            )}
            {check(
              "guard",
              "Source and instructions checked without warnings?",
            )}
            {check(
              "open",
              lead.kind === "Vacancy"
                ? "Role open with an active application route?"
                : "Explicit invitation active for this work?",
            )}
            {check(
              "location",
              "Location and work rights confirmed? " + policy.location,
            )}
            {check(
              "requirements",
              "Employer, schedule and mandatory requirements met?",
            )}
            {preferences &&
              keys.map((k) => {
                const entry = preferences[k];
                if (entry.priority === "Undecided") return null;
                return (
                  <label key={k}>
                    {criteria[k]} · {entry.priority} · {entry.value} matches the
                    evidence?
                    <select
                      name={k + "Match"}
                      defaultValue={
                        changed ? "Unknown" : (v?.matches?.[k] ?? "Unknown")
                      }
                    >
                      {["Unknown", "Yes", "No"].map((x) => (
                        <option key={x}>{x}</option>
                      ))}
                    </select>
                  </label>
                );
              })}
            {examples && examples.length > 0 && (
              <details>
                <summary>My work examples</summary>
                {examples.map((x, i) => (
                  <div className="decision" key={i}>
                    <b>
                      {x.origin} · {x.task}
                    </b>
                    <p>{x.action}</p>
                    <p>{x.result}</p>
                    <p>{x.link}</p>
                    <small>
                      {x.verified && x.share
                        ? "Checked and cleared by you · verify relevance before using"
                        : "Private only · check contribution and permission before use"}
                    </small>
                  </div>
                ))}
              </details>
            )}
            <fieldset>
              <legend>Guaranteed base</legend>
              <p>
                {target && target.priority !== "Undecided"
                  ? target.priority +
                    " · " +
                    (target.inclusive ? "at least " : "above ") +
                    target.value +
                    " " +
                    target.currency +
                    " / " +
                    target.period
                  : policy.minimum
                    ? "Required " +
                      (policy.inclusive ? "at least " : "above ") +
                      policy.minimum +
                      " " +
                      policy.currency +
                      " / hour"
                    : "Optional · leave unverified terms blank"}
              </p>
              {input("currency", "Currency code, e.g. EUR")}
              <div className="split">
                {input("low", "Fixed or minimum")}
                {input("high", "Maximum if range")}
              </div>
              <label>
                Pay period
                <select name="period" defaultValue={v?.period}>
                  {["hour", "week", "month", "year"].map((k) => (
                    <option key={k}>{k}</option>
                  ))}
                </select>
              </label>
              {input(
                "hours",
                "Verified paid hours per week for non-hourly work",
              )}
              {input("payProof", "Pay and hours evidence")}
              <details>
                <summary>Currency conversion</summary>
                {input("fx", "Source units per " + policy.currency)}
                {input("fxDate", "Rate checked", "date")}
                {input("fxUrl", "Exchange rate source", "url")}
              </details>
            </fieldset>
            {lead.kind === "Vacancy" && (
              <fieldset>
                <legend>Fit · optional</legend>
                <p>
                  Score 0–100. Keep unknown working style at 50. Scores appear
                  only after qualification. {policy.preference}
                </p>
                <div className="split">
                  {weights.map((w, i) => (
                    <label key={w}>
                      {w}
                      <input
                        type="number"
                        name="score"
                        required
                        min={0}
                        max={100}
                        defaultValue={v?.fit?.[i] ?? 50}
                      />
                    </label>
                  ))}
                </div>
                {input("fitProof", "Evidence and gaps to enable scoring")}
              </fieldset>
            )}
            <button disabled={busy} className="primary">
              Save review
            </button>
          </form>
        </details>
      )}
      {lead.reviews && lead.reviews.length > 1 && (
        <details>
          <summary>Review history ({lead.reviews.length})</summary>
          {lead.reviews.map(({ recorded, facts, revision }, index) => {
            const prior = lead.reviews?.[index + 1]?.facts;
            return (
              <div key={revision}>
                <b>{recorded}</b>
                {Object.entries(facts)
                  .filter(
                    ([k, x]) =>
                      JSON.stringify(prior?.[k as keyof Evidence]) !==
                      JSON.stringify(x),
                  )
                  .map(([k, x]) => (
                    <p key={k}>
                      {k} ·{" "}
                      {k === "matches"
                        ? JSON.stringify(x)
                        : prior
                          ? String(prior[k as keyof Evidence] || "—") + " → "
                          : ""}
                      {String(x) || "—"}
                    </p>
                  ))}
              </div>
            );
          })}
        </details>
      )}
    </section>
  );
}
