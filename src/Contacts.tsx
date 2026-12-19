import { Writing } from "./Writing.tsx";
import { useState, useRef } from "react";
import type { Lead } from "../server/leads.ts";
import type { ContactDecision } from "../server/contacts.ts";
import { request } from "./workspace.tsx";

export function Contacts({
  lead,
  zone,
  busy,
}: {
  lead: Lead;
  zone: string;
  busy: boolean;
}) {
  const [value, set] = useState<ContactDecision>(),
    [error, fail] = useState(""),
    [pending, wait] = useState(false),
    [writing, setWriting] = useState(false);
  const [channel, choose] = useState("Email"),
    [edited, change] = useState(false);
  const secret = useRef("");
  const status = useRef<HTMLDivElement>(null);
  const today = new Intl.DateTimeFormat("sv-SE", { timeZone: zone }).format(
    new Date(),
  );
  const blocked = busy || pending || writing;
  const r = value?.review?.route;
  async function run(operation: string, form?: HTMLFormElement) {
    wait(true);
    fail("");
    const data = form ? new FormData(form) : undefined;
    let payload;
    if (data) {
      const aliases = String(data.get("aliases"))
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      const fields = { ...Object.fromEntries(data), aliases };
      payload =
        operation === "route"
          ? {
              route: {
                ...fields,
                verified: data.has("verified"),
                independent: data.has("independent"),
              },
            }
          : {
              stop: Object.fromEntries(
                Object.entries(fields).filter(([, v]) => v),
              ),
            };
    }
    try {
      const item = await request<ContactDecision>(
        "contacts",
        {
          id: lead.id,
          leadVersion: lead.version,
          version: value?.version ?? 0,
          operation,
          ...payload,
        },
        [],
        false,
        secret.current,
      );
      set(item);
      if (operation === "load" || operation === "route") {
        choose(item.review?.route.channel ?? "Email");
        change(false);
      }
      if (operation === "stop") form?.reset();
    } catch (e) {
      const message = e instanceof Error ? e.message : "Try again.";
      if (message === "Locked") {
        set(undefined);
        secret.current = "";
      }
      fail(message);
    } finally {
      wait(false);
      requestAnimationFrame(() => status.current?.focus());
    }
  }
  const field = (
    label: string,
    name: string,
    initial = "",
    required = true,
    type = "text",
  ) => (
    <label>
      {label}
      <input
        name={name}
        type={type}
        defaultValue={initial}
        required={required}
        maxLength={
          type === "url" || ["destination", "published"].includes(name)
            ? 2048
            : 900
        }
      />
    </label>
  );
  const pick = (
    label: string,
    name: string,
    opts: string[],
    initial?: string,
  ) => (
    <label>
      {label}
      <select name={name} defaultValue={initial}>
        {opts.map((x) => (
          <option key={x}>{x}</option>
        ))}
      </select>
    </label>
  );
  const details = lead.reviews?.[0]?.facts;
  return (
    <section className="screen contacts">
      <details
        onToggle={(e) => {
          if (e.currentTarget.open && !value && !pending) void run("load");
        }}
      >
        <summary>Route &amp; contact history</summary>
        <div tabIndex={-1} ref={status} aria-live="polite">
          {pending ? (
            "Checking local records…"
          ) : error === "Locked" ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                secret.current = String(
                  new FormData(e.currentTarget).get("code"),
                ).trim();
                void run("load");
              }}
            >
              <label>
                Session code
                <input
                  name="code"
                  type="password"
                  autoComplete="off"
                  required
                />
              </label>
              <small>
                Choose Copy session code in the desktop window or open
                private-session.txt in your workspace folder. The code changes
                at each start.
              </small>
              <button disabled={blocked}>Unlock contact review</button>
            </form>
          ) : error ? (
            <div role="alert">
              {error}{" "}
              {!value && <button onClick={() => run("load")}>Retry</button>}
            </div>
          ) : (
            value && (
              <div className="decision">
                <b>{edited ? "Unsaved changes" : value.status}</b>
                {edited ? (
                  <p>Save to check this route.</p>
                ) : (
                  <>
                    {value.reasons.map((reason) => (
                      <p key={reason}>{reason}</p>
                    ))}
                    {value.status === "Form checklist" && (
                      <p>
                        Use the published form only. Check each field,
                        attachment and disclosure against the instructions.
                      </p>
                    )}
                    {value.status === "Manual draft" && (
                      <p>
                        {value.screening === "Exploratory"
                          ? "Exploratory only. "
                          : ""}
                        Open Writing &amp; outcomes to write or reopen an unsent
                        message. {r?.writing}. Mailbox availability unknown.
                      </p>
                    )}
                    {value.checker && value.review && (
                      <p>
                        Route check · {value.checker}
                        <br />
                        <code>{value.review.digest}</code>
                      </p>
                    )}
                  </>
                )}
                <small>
                  {value.connected
                    ? "Connected history required"
                    : "Manual history"}{" "}
                  · Checked on request
                </small>
              </div>
            )
          )}
        </div>
        {value && (
          <>
            <button disabled={blocked || edited} onClick={() => run("check")}>
              Recheck records
            </button>
            {r && details && (
              <Writing
                key={value.version}
                lead={lead}
                value={value}
                onChange={set}
                onPending={setWriting}
                disabled={blocked || edited}
                session={secret.current}
                today={today}
              />
            )}
            <details>
              <summary>Record a contact restriction</summary>
              <form
                autoComplete="off"
                onSubmit={(e) => {
                  e.preventDefault();
                  void run("stop", e.currentTarget);
                }}
              >
                <p>
                  Preserve evidence across roles at {lead.company}. A match
                  stops new approaches. Entries cannot be removed here.
                </p>
                {pick("History event", "status", [
                  "Unsure",
                  "Sent",
                  "Applied",
                  "Reply",
                  "Bounced",
                  "Opt-out",
                  "Pending",
                  "Excluded",
                ])}
                {field(
                  "Known aliases · comma separated",
                  "aliases",
                  r?.aliases.join(", "),
                  false,
                )}
                {field("Affected domain", "domain", r?.domain, false)}
                {field(
                  "Affected email",
                  "email",
                  r?.channel === "Email" ? r?.destination : "",
                  false,
                  "email",
                )}
                {field("Event evidence reference", "reference")}
                {field("Event date", "checked", today, true, "date")}
                <label className="choice">
                  <input type="checkbox" required />
                  Keep this restriction across roles
                </label>
                <button disabled={blocked}>Save restriction</button>
              </form>
            </details>
            {details ? (
              <form
                key={value.version}
                autoComplete="off"
                onChange={() => change(true)}
                onSubmit={(e) => {
                  e.preventDefault();
                  void run("route", e.currentTarget);
                }}
              >
                <fieldset disabled={blocked}>
                  <legend>Official instructions</legend>
                  {field(
                    "Employer domain",
                    "domain",
                    r?.domain ??
                      new URL(details.official).hostname.replace(/^www\./, ""),
                  )}
                  {field(
                    "Other names · comma separated",
                    "aliases",
                    r?.aliases.join(", "),
                    false,
                  )}
                  {field(
                    "Official route source",
                    "source",
                    r?.source ?? details.official,
                    true,
                    "url",
                  )}
                  {field(
                    "Exact hiring instructions",
                    "instructions",
                    r?.instructions,
                  )}
                  {pick(
                    "What does the employer welcome?",
                    "purpose",
                    [
                      "Unknown",
                      "Applications",
                      "Introductions",
                      "Form only",
                      "Not invited",
                    ],
                    r?.purpose,
                  )}
                  {pick(
                    "Writing restrictions",
                    "writing",
                    ["Unknown", "Unaided", "Manual", "Assistance permitted"],
                    r?.writing,
                  )}
                  <label>
                    Contact channel
                    <select
                      name="channel"
                      value={channel}
                      onChange={(e) => choose(e.target.value)}
                    >
                      <option>Email</option>
                      <option>Form</option>
                    </select>
                  </label>
                  {field(
                    channel === "Email"
                      ? "Recruiting email"
                      : "Required form URL",
                    "destination",
                    r?.destination,
                    true,
                    channel === "Email" ? "email" : "url",
                  )}
                  {field(
                    channel === "Email"
                      ? "Published address or exact mailto link"
                      : "Published form link",
                    "published",
                    r?.published,
                  )}
                  {channel === "Email" && (
                    <>
                      {field("Exact subject", "subject", r?.subject)}
                      {field(
                        "Second official source",
                        "second",
                        r?.second,
                        false,
                        "url",
                      )}
                      <label className="choice">
                        <input type="checkbox" name="independent" />I confirmed
                        the same address on two independently maintained
                        official pages.
                      </label>
                    </>
                  )}
                </fieldset>
                <fieldset disabled={blocked}>
                  <legend>First contact check</legend>
                  {pick(
                    "Have you contacted this employer?",
                    "history",
                    ["Unsure", "Yes", "No previous contact"],
                    r?.history,
                  )}
                  <small>
                    Check aliases, past applications, messages, receipts and
                    exclusions. A Yes records a lasting restriction. Resolve
                    uncertainty before preparing anything.
                  </small>
                  {field("Checked by", "reviewer", r?.reviewer)}
                  {field(
                    "Records checked and evidence reference",
                    "reference",
                    r?.reference,
                  )}
                  {field(
                    "Route checked",
                    "checked",
                    r?.checked ?? today,
                    true,
                    "date",
                  )}
                  <label className="choice">
                    <input name="verified" type="checkbox" />I checked all
                    channels, the invitation or vacancy, exact destination and
                    restrictions. No unresolved warnings.
                  </label>
                </fieldset>
                <button disabled={blocked} className="primary">
                  Save contact check
                </button>
              </form>
            ) : (
              <p>Save hiring evidence before checking a route.</p>
            )}
          </>
        )}
      </details>
    </section>
  );
}
