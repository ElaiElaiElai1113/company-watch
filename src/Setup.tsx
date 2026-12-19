import { useEffect, useRef, useState } from "react";
import type { Policy } from "../server/screen.ts";
import type { Profile, SavedProfile } from "../server/profile.ts";
import {
  criteria,
  keys,
  priorities,
  prioritiesHelp,
  arrangements,
  engagements,
  origins,
  periods,
} from "./profile.ts";
import { request } from "./workspace.tsx";
import { suggestions } from "./resume.ts";
import {
  guides,
  professions,
  stages,
  stageIdeas,
  workIdeas,
} from "./professions.ts";

type Example = Profile["examples"][number];
const blank: Example = {
  task: "",
  action: "",
  result: "",
  origin: "Other",
  verified: false,
  share: false,
  link: "",
};
type Props = {
  policy: Policy;
  known: boolean;
  code: string;
  onSaved: (item: SavedProfile, code: string) => Promise<void>;
  onExit: () => void;
};

function Resume({ add, full }: { add: (e: Example) => void; full: boolean }) {
  const [rows, show] = useState<Awaited<ReturnType<typeof suggestions>>>([]);
  const [message, say] = useState("");
  const active = useRef<AbortController | null>(null);
  useEffect(() => () => active.current?.abort(), []);
  async function read(file: File) {
    active.current?.abort();
    const job = (active.current = new AbortController());
    show([]);
    say("Reading locally…");
    try {
      const items = await suggestions(file, job.signal);
      if (job.signal.aborted) return;
      show(items);
      say("Check each line. Only confirm work you did personally.");
    } catch {
      if (!job.signal.aborted)
        say(
          "Could not read this file. Try unlocked text, a smaller file or add an example by hand.",
        );
    }
  }
  function discard(id: number, confirmed = false) {
    show(rows.filter((row) => row.id !== id));
    say(
      confirmed
        ? "Added below. Complete the task, source and result before saving."
        : "Suggestion discarded.",
    );
  }
  return (
    <details>
      <summary>Use a résumé · optional</summary>
      <p>
        Choose a UTF-8 text file or a text PDF. Limit 2 MB, 10 pages and 60,000
        characters. No scans or passwords. Up to 30 lines appear here for
        correction. The original stays in your browser and is discarded after
        reading.
      </p>
      <label>
        Résumé file
        <input
          type="file"
          accept=".txt,.pdf"
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (file) void read(file);
          }}
        />
      </label>
      <p aria-live="polite">{message}</p>
      {rows.length > 0 && (
        <button
          type="button"
          onClick={() => {
            show([]);
            say(
              "Suggestions cleared. Confirmed examples remain editable below.",
            );
          }}
        >
          Discard remaining suggestions
        </button>
      )}
      {rows.map((row) => (
        <div className="suggestion" key={row.id}>
          <div className="split">
            <div>
              <b>Original line</b>
              <p>{row.source}</p>
            </div>
            <label>
              My action
              <textarea
                maxLength={900}
                value={row.value}
                onChange={(e) =>
                  show(
                    rows.map((it) =>
                      it.id === row.id ? { ...it, value: e.target.value } : it,
                    ),
                  )
                }
              />
            </label>
          </div>
          <div className="actions">
            <button
              type="button"
              disabled={full || !row.value.trim()}
              onClick={() => {
                add({
                  ...blank,
                  action: row.value.trim().replace(/\s+/g, " "),
                });
                discard(row.id, true);
              }}
            >
              Confirm this action
            </button>
            <button type="button" onClick={() => discard(row.id)}>
              Discard
            </button>
          </div>
        </div>
      ))}
    </details>
  );
}

export function Setup({ policy, known, code, onSaved, onExit }: Props) {
  const [item, set] = useState<SavedProfile>();
  const [busy, wait] = useState(false),
    [error, fail] = useState("");
  const heading = useRef<HTMLHeadingElement>(null);
  const secret = useRef(code);
  const feedback = useRef<HTMLDivElement>(null);
  const [dirty, change] = useState(false);
  useEffect(() => heading.current?.focus(), [!!item]);
  async function run(save = false) {
    wait(true);
    fail("");
    try {
      const result = await request<SavedProfile>(
        "profile",
        save ? { profile: item!.profile, version: item!.version } : undefined,
        [],
        false,
        secret.current,
      );
      set(result);
      if (save) {
        change(false);
        await onSaved(result, secret.current);
      }
    } catch (e) {
      const message = e instanceof Error ? e.message : "Try again.";
      fail(
        message === "Locked"
          ? "Use Copy session code in the desktop window or find the current code in private-session.txt."
          : message,
      );
      requestAnimationFrame(() => feedback.current?.focus());
    } finally {
      wait(false);
    }
  }
  const update = (patch: Partial<Profile>) => {
    set({ ...item!, profile: { ...item!.profile, ...patch } });
    change(true);
    fail("");
  };
  const locked = policy.guided?.locked ?? !!(policy.gate || policy.minimum);
  const { preferences: p, examples } = item?.profile ?? {};
  const { profession = "Custom role", stage = "Choose later" } =
    item?.profile ?? {};
  const guide = guides[profession];
  const pay = p?.pay;
  const priority = (name: keyof Profile["preferences"]) => (
    <label>
      {name === "pay" ? "Pay" : criteria[name]} priority
      <select
        value={p![name].priority}
        onChange={(e) =>
          update({
            preferences: {
              ...p!,
              [name]: { ...p![name], priority: e.target.value },
            },
          })
        }
      >
        {priorities.map((v) => (
          <option key={v}>{v}</option>
        ))}
      </select>
    </label>
  );
  const add = (example: Example) =>
    update({ examples: [...examples!, example] });
  return (
    <section className="sheet screen setup">
      <h2 tabIndex={-1} ref={heading}>
        {!item
          ? known
            ? "Resume setup"
            : "Start my search"
          : "What work do you want?"}
      </h2>
      {error && (
        <div className="warn" role="alert" ref={feedback} tabIndex={-1}>
          {error}
        </div>
      )}
      {!item || !p || !pay || !examples ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            secret.current = String(
              new FormData(e.currentTarget).get("code") ?? secret.current,
            ).trim();
            void run();
          }}
        >
          <p>
            {code
              ? "Your current session is active."
              : "Choose Copy session code in the desktop window or open private-session.txt in your workspace folder. Paste the current code below."}{" "}
            Your profile stays in this unencrypted local workspace. Use a
            trusted computer.
          </p>
          {!code && (
            <label>
              Session code
              <input type="password" name="code" autoComplete="off" required />
            </label>
          )}
          <div className="actions">
            <button className="primary" disabled={busy}>
              Unlock profile
            </button>
            <button type="button" disabled={busy} onClick={onExit}>
              Skip setup
            </button>
          </div>
        </form>
      ) : (
        <form
          autoComplete="off"
          spellCheck={false}
          onSubmit={(e) => {
            e.preventDefault();
            void run(true);
          }}
        >
          <p>
            {prioritiesHelp} For example, make remote work required if you can’t
            commute.
          </p>
          <fieldset disabled={busy}>
            <legend>01 · Search preferences</legend>
            <div className="split">
              <label>
                Profession
                <select
                  value={profession}
                  onChange={(e) =>
                    update({
                      profession: e.target.value as Profile["profession"],
                    })
                  }
                >
                  {professions.map((v) => (
                    <option key={v}>{v}</option>
                  ))}
                </select>
              </label>
              <label>
                Career stage
                <select
                  value={stage}
                  onChange={(e) =>
                    update({ stage: e.target.value as Profile["stage"] })
                  }
                >
                  {stages.map((v) => (
                    <option key={v}>{v}</option>
                  ))}
                </select>
              </label>
            </div>
            <div className="query" aria-live="polite">
              <p>{guide.employer}</p>
              {stageIdeas[stage] && <p>{stageIdeas[stage]}</p>}
              <small>
                These suggestions only guide your search. Set any title under
                Role for screening. Changing profession keeps your rules and
                contact restrictions.
              </small>
              {guide.terms && p.role.value !== profession && (
                <button
                  type="button"
                  onClick={() =>
                    update({
                      preferences: {
                        ...p,
                        role: { ...p.role, value: profession },
                      },
                    })
                  }
                >
                  {p.role.value ? "Replace role with " : "Use role · "}
                  {profession}
                </button>
              )}
            </div>
            {keys.map((key) => {
              if (key === "zone" && locked) return null;
              const opts =
                key === "engagement"
                  ? engagements
                  : key === "arrangement"
                    ? arrangements
                    : null;
              const field = p[key];
              const edit = (value: string) =>
                update({ preferences: { ...p, [key]: { ...field, value } } });
              const required = field.priority !== "Undecided";
              return (
                <div className="criterion" key={key}>
                  <label>
                    {criteria[key]}
                    {opts ? (
                      <select
                        required={required}
                        value={field.value}
                        onChange={(e) => edit(e.target.value)}
                      >
                        <option value="">Choose later</option>
                        {opts.map((v) => (
                          <option key={v}>{v}</option>
                        ))}
                      </select>
                    ) : (
                      <input
                        value={field.value}
                        required={required}
                        maxLength={180}
                        placeholder={key === "zone" ? "Area/City" : ""}
                        onChange={(e) => edit(e.target.value)}
                      />
                    )}
                  </label>
                  {priority(key)}
                  {key === "engagement" && field.value && (
                    <small className="workAdvice" aria-live="polite">
                      {workIdeas[field.value]}
                    </small>
                  )}
                </div>
              );
            })}
            <small>
              Only enter work rights you have confirmed. Employer requirements
              always apply. The time zone sets the review day, even when its
              priority is undecided.
            </small>
          </fieldset>
          <fieldset disabled={busy}>
            <legend>02 · Guaranteed base</legend>
            {locked ? (
              <>
                <p>
                  Workspace rules protect pay and time zone. {policy.timeZone} ·{" "}
                  {policy.currency}{" "}
                  {policy.minimum
                    ? (policy.inclusive ? "at least " : "above ") +
                      policy.minimum +
                      " per paid hour"
                    : "· optional pay"}
                </p>
                {(pay.value || pay.currency || p.zone.value) && (
                  <button
                    type="button"
                    onClick={() =>
                      update({
                        preferences: {
                          ...p,
                          zone: { value: "", priority: "Undecided" },
                          pay: {
                            value: "",
                            currency: "",
                            period: "hour",
                            inclusive: false,
                            priority: "Undecided",
                          },
                        },
                      })
                    }
                  >
                    Clear overlapping profile pay and time zone
                  </button>
                )}
              </>
            ) : (
              <>
                <div className="split">
                  <label>
                    Currency code
                    <input
                      maxLength={3}
                      pattern="[A-Z]{3}"
                      required={!!pay.value}
                      value={pay.currency}
                      onChange={(e) =>
                        update({
                          preferences: {
                            ...p,
                            pay: {
                              ...pay,
                              currency: e.target.value.toUpperCase(),
                            },
                          },
                        })
                      }
                    />
                  </label>
                  <label>
                    Pay period
                    <select
                      value={pay.period}
                      onChange={(e) =>
                        update({
                          preferences: {
                            ...p,
                            pay: {
                              ...pay,
                              period: e.target.value as typeof pay.period,
                            },
                          },
                        })
                      }
                    >
                      {periods.map((v) => (
                        <option key={v}>{v}</option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Comparison
                    <select
                      value={pay.inclusive ? "At least" : "Above"}
                      onChange={(e) =>
                        update({
                          preferences: {
                            ...p,
                            pay: {
                              ...pay,
                              inclusive: e.target.value === "At least",
                            },
                          },
                        })
                      }
                    >
                      <option>Above</option>
                      <option>At least</option>
                    </select>
                  </label>
                  <label>
                    Minimum base
                    <input
                      inputMode="decimal"
                      required={pay.priority !== "Undecided"}
                      value={pay.value}
                      maxLength={21}
                      onChange={(e) =>
                        update({
                          preferences: {
                            ...p,
                            pay: { ...pay, value: e.target.value },
                          },
                        })
                      }
                    />
                  </label>
                </div>
                {priority("pay")}
                <small>
                  Use a three-letter currency code and a positive decimal.
                  Hourly comparisons use paid hours. Never treat an estimated
                  project fee as guaranteed hourly pay.
                </small>
              </>
            )}
          </fieldset>
          <fieldset disabled={busy}>
            <legend>03 · What have you done?</legend>
            <b>{guide.example}</b>
            <p>
              Examples are optional. School, personal and volunteer work count.
              Use only facts you can support and have permission to share.
              Nothing is copied to a draft.
            </p>
            <Resume add={add} full={examples.length >= 20} />
            {examples.map((example, i) => {
              const patch = (fields: Partial<Example>) =>
                update({
                  examples: examples.map((x, n) =>
                    n !== i
                      ? x
                      : {
                          ...x,
                          ...fields,
                          ...("verified" in fields || "share" in fields
                            ? {}
                            : { verified: false, share: false }),
                        },
                  ),
                });
              return (
                <div className="suggestion" key={i}>
                  <h3>Example {i + 1}</h3>
                  <label>
                    Source
                    <select
                      value={example.origin}
                      onChange={(e) =>
                        patch({ origin: e.target.value as Example["origin"] })
                      }
                    >
                      {origins.map((v) => (
                        <option key={v}>{v}</option>
                      ))}
                    </select>
                  </label>
                  {(["task", "action", "result", "link"] as const).map(
                    (k, i) => (
                      <label key={k}>
                        {
                          [
                            "Task",
                            "What I did",
                            "Result or how I checked it",
                            "Public HTTPS link (optional)",
                          ][i]
                        }
                        <input
                          value={example[k]}
                          maxLength={k === "link" ? 2048 : 900}
                          type={k === "link" ? "url" : "text"}
                          required={k !== "link"}
                          onChange={(e) => patch({ [k]: e.target.value })}
                        />
                      </label>
                    ),
                  )}
                  <label className="choice">
                    <input
                      type="checkbox"
                      checked={example.verified}
                      onChange={(e) => patch({ verified: e.target.checked })}
                    />
                    I checked this contribution against evidence
                  </label>
                  <label className="choice">
                    <input
                      type="checkbox"
                      checked={example.share}
                      onChange={(e) => patch({ share: e.target.checked })}
                    />
                    I have permission to share these details
                  </label>
                  <button
                    type="button"
                    onClick={() =>
                      update({ examples: examples.filter((_, n) => n !== i) })
                    }
                  >
                    Remove example {i + 1}
                  </button>
                </div>
              );
            })}
            {examples.length < 20 ? (
              <button type="button" onClick={() => add(blank)}>
                Add an example
              </button>
            ) : (
              <p>20 examples saved or in progress.</p>
            )}
          </fieldset>
          <p>
            Changing search preferences requires a new evidence check. Save to
            keep your edits. Unconfirmed résumé suggestions disappear when you
            leave.
          </p>
          <div className="actions">
            <button className="primary" disabled={busy}>
              {busy ? "Saving…" : "Save profile"}
            </button>
            {!dirty && (
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  void onSaved(item, secret.current).catch(() =>
                    fail("Reload the workspace and try again."),
                  )
                }
              >
                Continue to employers
              </button>
            )}
            <button type="button" disabled={busy} onClick={onExit}>
              {dirty ? "Discard changes" : "Skip setup"}
            </button>
          </div>
        </form>
      )}
    </section>
  );
}
