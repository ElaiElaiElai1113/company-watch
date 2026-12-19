import { useRef, useState, type FormEvent } from "react";
import type { Desk } from "../server/writing.ts";
import type { ContactDecision } from "../server/contacts.ts";
import type { Lead } from "../server/leads.ts";
import { request } from "./workspace.tsx";

const field = (label: string, name: string, value = "", required = true) => (
  <label>
    {label}
    <input
      name={name}
      defaultValue={value}
      maxLength={900}
      required={required}
    />
  </label>
);
const confirm = (label: string, name = "confirmed", required = true) => (
  <label className="choice">
    <input name={name} type="checkbox" required={required} />
    {label}
  </label>
);

function LocalWriter({
  data,
  run,
}: {
  data: Desk;
  run: (op: string, payload?: object) => Promise<void>;
}) {
  const {
    preview,
    comparison,
    drafts: [draft],
  } = data;
  const { revision, claim } = draft;
  const [excerpt, setExcerpt] = useState("");
  const [discarded, discard] = useState("");
  const active = comparison && discarded !== comparison.token;
  const updated = active
    ? claim.replace(comparison.excerpt, () => comparison.rewrite)
    : "";
  return (
    <details className="local-writer">
      <summary>Optional local rewrite</summary>
      {!data.localWriter ? (
        <p>
          Off. To enable Ollama, see local contact review in the project docs.
          You can keep writing manually.
        </p>
      ) : active ? (
        <>
          <div className="comparison" tabIndex={-1}>
            <div>
              <b>Saved claim</b>
              <p>{claim}</p>
            </div>
            <div>
              <b>Proposed claim</b>
              <p>{updated}</p>
            </div>
          </div>
          <p>
            Only the first matching claim will change. Check every detail, even
            if the change looks small. Discard invented details or wording you
            cannot share.
          </p>
          <button type="button" onClick={() => discard(comparison.token)}>
            Discard suggestion
          </button>
          <form
            autoComplete="off"
            onSubmit={(e) => {
              e.preventDefault();
              const fields = new FormData(e.currentTarget);
              void run("adopt", {
                revision,
                approval: { ...comparison, consent: fields.has("confirmed") },
                proof: fields.get("proof"),
                check: fields.get("check"),
              });
            }}
          >
            {field("Proof for the proposed claim", "proof")}
            {field("How I checked the new wording", "check")}
            {confirm(
              "I verified every factual addition against this proof. The wording is shareable and the employer allows assistance.",
            )}
            <button>Save assisted version for editing</button>
          </form>
        </>
      ) : (
        <>
          <p>
            Copy one short passage from your claim. Leave out names, numbers,
            contacts, links and private details. You choose what is safe to
            share.
          </p>
          <blockquote>{claim}</blockquote>
          <form
            autoComplete="off"
            onSubmit={(e) => {
              e.preventDefault();
              void run("preview", { revision, selection: { excerpt } });
            }}
          >
            <label>
              Exact passage to rewrite
              <input
                required
                minLength={4}
                maxLength={280}
                value={excerpt}
                onChange={(e) => {
                  setExcerpt(e.target.value);
                  if (preview) discard(preview.token);
                }}
              />
            </label>
            <button disabled={!claim.includes(excerpt) || excerpt.length < 4}>
              Preview request
            </button>
          </form>
          {preview &&
            discarded !== preview.token &&
            excerpt === preview.excerpt && (
              <form
                key={preview.token}
                tabIndex={-1}
                onSubmit={(e) => {
                  e.preventDefault();
                  const consent = new FormData(e.currentTarget).has(
                    "confirmed",
                  );
                  discard(preview.token);
                  void run("generate", {
                    revision,
                    selection: { excerpt, token: preview.token, consent },
                  });
                }}
              >
                <b>Exact request to {preview.destination}</b>
                <code>{preview.body}</code>
                <small>
                  Ollama runs on this computer. We check /api/status for
                  disabled cloud features first. Local computing uses power. No
                  API fee is expected. Local logs and retention are unknown.
                </small>
                {confirm(
                  "I removed private and restricted details and approve this one request to local Ollama.",
                )}
                <button>Ask Ollama once</button>
              </form>
            )}
        </>
      )}
    </details>
  );
}

export function Writing({
  lead,
  value,
  onChange,
  onPending,
  disabled,
  session,
  today,
}: {
  lead: Lead;
  value: ContactDecision;
  onPending: (pending: boolean) => void;
  onChange: (d: ContactDecision) => void;
  disabled: boolean;
  session: string;
  today: string;
}) {
  const [data, set] = useState<Desk>(),
    [pending, wait] = useState(false),
    [error, fail] = useState(""),
    [type, select] = useState("Reply"),
    [edits, edit] = useState<FormData>(),
    [intervalMode, mode] = useState("never");
  const code = useRef(session);
  const status = useRef<HTMLDivElement>(null);
  const latest = data?.drafts[0];
  const revision = latest?.revision ?? 0;
  const r = value.review!.route;
  const email = r.channel === "Email";
  const ready = value.status === "Manual draft";
  const dirty = !!edits;
  // A sibling history check replaces the decision. Only show thread results from this snapshot.
  const fresh = data?.decision === value;
  const current = data?.current && ready;
  const outbound = type === "Sent" || type === "Submitted";
  const facts = lead.reviews![0].facts;
  async function run(
    operation: string,
    payload: object = {},
    form?: HTMLFormElement,
  ) {
    let focusResult = false;
    wait(true);
    onPending(true);
    fail("");
    try {
      const next = await request<Desk>(
        "writing",
        {
          operation,
          id: lead.id,
          version: value.version,
          leadVersion: lead.version,
          ...payload,
        },
        [],
        false,
        code.current,
      );
      set(next);
      focusResult = !!(next.preview || next.comparison);
      onChange(next.decision);
      if (next.error) fail(next.error);
      else {
        if (operation === "save") edit(undefined);
        if (operation === "event") {
          form?.reset();
          select("Reply");
          mode("never");
        }
        if (next.packet) {
          const link = document.createElement("a");
          link.href = URL.createObjectURL(
            new Blob([JSON.stringify(next.packet, null, 2)], {
              type: "application/json",
            }),
          );
          link.download = "opportunity.json";
          link.click();
          setTimeout(() => URL.revokeObjectURL(link.href), 1000);
          form?.reset();
        }
      }
    } catch (e) {
      const message = e instanceof Error ? e.message : "";
      if (message === "Locked") {
        code.current = "";
        fail(
          "Check the private code. Use Copy session code in the desktop window or open private-session.txt and try again.",
        );
      } else if (e instanceof TypeError) {
        fail(
          "Connection lost. Check the desktop window. Keep a private copy of any edits before reloading and check the saved version before trying again.",
        );
      } else
        fail(
          operation === "save"
            ? "Check each field and the exact claim. If another edit was saved, copy your changes before reloading."
            : operation === "preview"
              ? "Choose a short exact passage without numbers, contacts, links or special characters. Recheck the saved version."
              : operation === "generate" || operation === "adopt"
                ? "Check current records and start a new preview. No automatic retry."
                : operation === "event"
                  ? "Check the receipt for duplicates, the date and all required fields. Recheck the route if it changed."
                  : "Recheck current evidence, instructions, history and writing restrictions. Reload after copying any changes.",
        );
    } finally {
      wait(false);
      onPending(false);
      requestAnimationFrame(() => {
        const target =
          focusResult &&
          status.current?.parentElement?.querySelector<HTMLElement>(
            ".local-writer [tabindex]",
          );
        if (target) target.focus();
        else status.current?.focus();
      });
    }
  }
  function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fields = new FormData(e.currentTarget);
    if (
      !String(fields.get("body")).includes(String(fields.get("claim")).trim())
    ) {
      fail(
        "Include that exact claim in your message or copy the matching sentence into Exact claim.",
      );
      status.current?.focus();
      return;
    }
    if (
      fields.get("verdict") === "Ready for human review" &&
      !fields.has("reviewed")
    ) {
      fail(
        "Read the message aloud and confirm the final review, or choose Changes needed to keep working.",
      );
      status.current?.focus();
      return;
    }
    void run("save", {
      revision,
      draft: {
        ...Object.fromEntries(fields),
        verified: fields.has("verified"),
        reviewed: fields.has("reviewed"),
      },
    });
  }
  function record(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fields = new FormData(e.currentTarget);
    const interval = fields.get("interval");
    void run(
      "event",
      {
        event: {
          ...Object.fromEntries(fields),
          confirmed: fields.has("confirmed"),
          interval:
            interval === "never"
              ? null
              : interval
                ? Number(interval)
                : undefined,
        },
      },
      e.currentTarget,
    );
  }
  return (
    <details
      className="writing"
      onToggle={(e) => {
        // Nested panels also emit toggle. Reloading here can interrupt their
        // first keyboard action and replace the active preview.
        if (e.target !== e.currentTarget) return;
        if (e.currentTarget.open && code.current && !pending && !dirty)
          void run("load");
      }}
    >
      <summary>Writing &amp; outcomes</summary>
      <div ref={status} tabIndex={-1} aria-live="polite">
        {pending ? (
          "Checking local records…"
        ) : error ? (
          <p role="alert">{error}</p>
        ) : (
          data && (
            <>
              {latest && (
                <b>
                  {current
                    ? "Version " + revision + " · " + latest.verdict
                    : "Previous version · Hold"}{" "}
                  · Unsent · {latest.assisted ? "Assisted by Ollama" : "Manual"}
                </b>
              )}
              {data.events[0] && (
                <p className="decision">
                  Latest record · {data.events[0].type}.{" "}
                  {value.status === "Blocked"
                    ? "No further contact."
                    : "Review the original evidence before acting."}
                </p>
              )}
              {fresh && data.suggestion && (
                <p className="decision">{data.suggestion}</p>
              )}
            </>
          )
        )}
      </div>
      <fieldset disabled={disabled || pending}>
        {!data ? (
          <form
            autoComplete="off"
            onSubmit={(e) => {
              e.preventDefault();
              code.current = String(
                new FormData(e.currentTarget).get("code"),
              ).trim();
              void run("load");
            }}
          >
            <label>
              Private code
              <input name="code" type="password" autoComplete="off" required />
            </label>
            <small>
              Choose Copy session code in the desktop window or open
              private-session.txt in this workspace. The code changes after
              restart.
            </small>
            <button>Open private records</button>
          </form>
        ) : (
          <>
            <p>
              {value.screening} · {r.destination}
              <br />
              {email && (
                <>
                  Subject · {r.subject}
                  <br />
                </>
              )}
              {r.instructions}
            </p>
            {!ready && edits && (
              <div className="decision">
                <b>Unsaved edits · Read only</b>
                <p>
                  Preparation is on hold. Keep these edits privately before
                  leaving this record. Nothing was saved or sent.
                </p>
                <label>
                  Unsent message
                  <textarea
                    spellCheck={false}
                    readOnly
                    value={String(edits.get("body"))}
                  />
                </label>
                {["claim", "proof", "check", "questions", "reason"].map(
                  (name) =>
                    edits.get(name) ? (
                      <p key={name}>
                        {name} · {String(edits.get(name))}
                      </p>
                    ) : null,
                )}
              </div>
            )}
            {ready && (
              <>
                <small>
                  Unsent · {r.writing}. {facts.excerpt} ({facts.checked})
                </small>
                {r.writing !== "Unaided" && (
                  <p>
                    {value.screening === "Exploratory"
                      ? "Which missing terms need a short question?"
                      : lead.kind === "Vacancy"
                        ? "Which requirement can you demonstrate?"
                        : "What work are you looking for?"}{" "}
                    Why this team? Describe one thing you did and how you
                    checked it. If no sample is required, you can instead ask a
                    specific question about the invitation and cite the
                    published wording in your private proof notes. What could
                    they answer in one reply?
                  </p>
                )}
                <form
                  key={revision}
                  autoComplete="off"
                  onSubmit={save}
                  onChange={(e) => edit(new FormData(e.currentTarget))}
                >
                  {latest && (
                    <b>
                      Editing a new version · Your saved message is unchanged
                      until you save again.
                    </b>
                  )}
                  <label>
                    Unsent message
                    <textarea
                      name="body"
                      required
                      maxLength={12000}
                      defaultValue={
                        edits
                          ? String(edits.get("body"))
                          : current
                            ? latest?.body
                            : ""
                      }
                      spellCheck={false}
                    />
                  </label>
                  {field(
                    "Exact claim from the message",
                    "claim",
                    edits
                      ? String(edits.get("claim"))
                      : current
                        ? latest?.claim
                        : "",
                  )}
                  {field(
                    "Proof reference · private",
                    "proof",
                    edits
                      ? String(edits.get("proof"))
                      : current
                        ? latest?.proof
                        : "",
                  )}
                  {field(
                    "How I verified it",
                    "check",
                    edits
                      ? String(edits.get("check"))
                      : current
                        ? latest?.check
                        : "",
                  )}
                  {field(
                    "Open questions (optional)",
                    "questions",
                    edits
                      ? String(edits.get("questions"))
                      : current
                        ? latest?.questions
                        : "",
                    false,
                  )}
                  {field(
                    "Reason for this version",
                    "reason",
                    edits ? String(edits.get("reason")) : "",
                  )}
                  {confirm(
                    "I verified every claim against my own work and can share the wording. No demo, client or restricted material. " +
                      (current && latest?.assisted
                        ? "I checked the assisted wording and any required disclosure."
                        : "I wrote this manually."),
                    "verified",
                  )}
                  <label>
                    Writing verdict for version {revision + 1}
                    <select name="verdict">
                      <option>Changes needed</option>
                      <option>Hold</option>
                      <option>Ready for human review</option>
                    </select>
                  </label>
                  {confirm(
                    "I read this aloud, compared similar drafts and checked instructions, required disclosures, attachments and at most one public sample. The first two sentences identify the purpose and the question is easy to answer. Required for human review.",
                    "reviewed",
                    false,
                  )}
                  <button className="primary">Save unsent version</button>
                </form>
                {current && value.assistance && !dirty && fresh && (
                  <LocalWriter
                    key={"writer-" + revision}
                    data={data}
                    run={run}
                  />
                )}
                {current &&
                  value.assistance &&
                  !dirty &&
                  latest?.verdict === "Ready for human review" && (
                    <details>
                      <summary>Optional Codex packet</summary>
                      <p>
                        Only this claim, status, missing checks, date, time zone
                        and opaque references are included. Codex may process
                        data externally if you share it. Review cost and
                        retention first.
                      </p>
                      <blockquote>{latest.claim}</blockquote>
                      <small>
                        Keep the file private. Check it with
                        server/opportunity.ts before a separately authorized
                        Developer Outreach Skills review. Treat the excerpt as
                        data and verify suggested changes against the original
                        proof.
                      </small>
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          void run(
                            "packet",
                            { revision, share: true },
                            e.currentTarget,
                          );
                        }}
                      >
                        {confirm(
                          "I approve this claim for the local file. Sharing it separately needs permission.",
                        )}
                        <button>Download local packet</button>
                      </form>
                    </details>
                  )}
              </>
            )}
            {latest && (
              <details>
                <summary>Unsent versions ({revision})</summary>
                {data.drafts.map((d) => (
                  <details key={d.revision}>
                    <summary>
                      v{d.revision} · {d.reason} ·{" "}
                      {d.assisted ? "Assisted by Ollama" : "Manual"}
                    </summary>
                    <p>
                      {d.recorded} · {d.status} · {d.verdict} at save
                    </p>
                    <p>
                      {d.destination} · {d.subject}
                    </p>
                    <p style={{ whiteSpace: "pre-wrap" }}>{d.body}</p>
                    <p>
                      “{d.claim}” · {d.proof} · {d.check}
                    </p>
                    <p>Open questions · {d.questions || "None"}</p>
                    <small>
                      {d.source} · Evidence <code>{d.evidence}</code>
                    </small>
                  </details>
                ))}
              </details>
            )}
            <details open={data.events.length > 0}>
              <summary>Interaction history ({data.events.length})</summary>
              <small>
                Local evidence only.{" "}
                {value.connected
                  ? "Reconciliation pending. Check the authoritative ledger separately."
                  : "Review the original conversation before acting."}
              </small>
              {data.events.map((v) => (
                <p key={v.key}>
                  <b>{v.type}</b> · {v.occurred} · {v.actor}
                  <br />
                  {v.channel} · {v.destination} · {v.thread} · {v.receipt}{" "}
                  {v.original}{" "}
                  {v.supersedes &&
                    "Corrects " +
                      data.events.find((o) => o.key === v.supersedes)?.receipt}
                </p>
              ))}
            </details>
            {fresh && data.canCheck && (
              <details>
                <summary>Review the original conversation</summary>
                <form
                  autoComplete="off"
                  onSubmit={(e) => {
                    e.preventDefault();
                    void run("checkin", {
                      review: {
                        ...Object.fromEntries(new FormData(e.currentTarget)),
                        checked: today,
                        confirmed: true,
                      },
                    });
                  }}
                >
                  {field("Exact original thread", "thread")}
                  {field("Review evidence", "reference")}
                  {field("Reviewer", "actor")}
                  {confirm(
                    "I checked this thread and all other channels today. The invitation, destination and rules are unchanged. No follow-up, reply, bounce, opt-out or competing approach. One same-thread check-in is allowed.",
                  )}
                  <button>Evaluate once</button>
                </form>
              </details>
            )}
            <details>
              <summary>Record an interaction</summary>
              <p>
                Use original evidence only. Imported records belong under
                restrictions. This action never contacts anyone.
              </p>
              <form autoComplete="off" onSubmit={record}>
                <label>
                  Interaction type
                  <select
                    name="type"
                    value={type}
                    onChange={(e) => select(e.target.value)}
                  >
                    {[
                      "Reply",
                      "Automated reply",
                      "Interview",
                      "Rejected",
                      "Closed",
                      "Bounced",
                      "Opt-out",
                      email ? "Sent" : "Submitted",
                      ...(data.events.length ? ["Correction"] : []),
                    ].map((t) => (
                      <option key={t}>{t}</option>
                    ))}
                  </select>
                </label>
                {type === "Correction" && (
                  <label>
                    Corrected receipt
                    <select name="supersedes">
                      {data.events.map((e) => (
                        <option key={e.key} value={e.key}>
                          {e.receipt}
                        </option>
                      ))}
                    </select>
                    Prior restrictions remain active.
                  </label>
                )}
                {field("Receipt reference", "receipt")}
                {field("Thread reference", "thread")}
                {field("Recorded by", "actor")}
                {field("Occurred at · ISO with UTC offset", "occurred")}
                <small>Use a timestamp such as 2025-05-01T12:00:00Z.</small>
                {outbound && field("Original text reference", "original")}
                {type === "Sent" && (
                  <label>
                    Check-in rules
                    <select
                      value={intervalMode}
                      onChange={(e) => mode(e.target.value)}
                    >
                      <option value="never">None permitted or unknown</option>
                      <option value="">
                        No requested interval · seven days
                      </option>
                      <option value="custom">Requested interval</option>
                    </select>
                    {intervalMode === "custom" ? (
                      <input
                        type="number"
                        name="interval"
                        required
                        min={1}
                        max={3650}
                        placeholder="Calendar days"
                      />
                    ) : (
                      <input
                        type="hidden"
                        name="interval"
                        value={intervalMode}
                      />
                    )}
                  </label>
                )}
                {confirm(
                  "I directly verified this interaction on this route. This is new evidence, not an import. Keep the restriction across roles.",
                )}
                <button>Record locally</button>
              </form>
            </details>
          </>
        )}
      </fieldset>
    </details>
  );
}
