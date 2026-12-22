import { useState, useRef, useLayoutEffect, type ReactNode } from "react";
import {
  ArrowRight,
  ArrowLeft,
  CodeXml,
  PenTool,
  Rss,
  RotateCcw,
  Radar,
  CirclePause,
  CircleCheck,
  Ban,
  BookOpen,
  Files,
  Mail,
  type LucideIcon,
} from "lucide-react";
import "./practice.css";

const paths = ["Developer", "Designer", "Feed inbox"] as const;
type Path = (typeof paths)[number];
const symbols = [CodeXml, PenTool, Rss];

function Evidence({
  label,
  children,
  current = false,
}: {
  label: string;
  children: ReactNode;
  current?: boolean;
}) {
  return (
    <div className={current ? "evidence current" : "evidence"}>
      <b>{label}</b>
      <p>{children}</p>
    </div>
  );
}

function Developer({ step }: { step: number }) {
  return (
    <>
      <div className="casefile">
        <div className="eyebrow">
          <Files /> Linked sources
        </div>
        <h2>Fernwick Transit</h2>
        <strong>Test developer · FT-27</strong>
        <p>
          One opening, two references. The job board and the employer list the
          same team and role ID.
        </p>
        <Evidence label="Job board · 4 May">
          Remote across Europe. Experience testing ticket scanners required.
        </Evidence>
        <Evidence label="Careers page · 4 May">
          “Remote in selected countries. Guaranteed base of €26 per hour.”
        </Evidence>
        {step > 0 && (
          <Evidence current label="Careers update · 6 May">
            “Finland is eligible. FT-27 is open. Apply through the form only.”
          </Evidence>
        )}
      </div>
      <div className="assessment">
        <div className="eyebrow">
          <BookOpen /> Sample criteria
        </div>
        <p>
          Robin can work in Finland and wants a remote role paying at least €22
          per hour.
        </p>
        {step === 0 && (
          <>
            <h3>Does the employer accept applicants in Finland?</h3>
            <p>
              The employer only accepts applicants in selected countries.
              Confirm the list before weighing Robin’s experience.
            </p>
          </>
        )}
        {step === 1 && (
          <>
            <h3>Qualified for review</h3>
            <p>
              Finland is listed and the base meets Robin’s minimum. Compare the
              required scanner experience with a checked example.
            </p>
          </>
        )}
        {step < 2 ? (
          <div className="match">
            <div className="eyebrow">Work sample · Transit app</div>
            <h3>I tested ticket scanning.</h3>
            {step === 0 ? (
              <p>A relevant skill can’t resolve a location question.</p>
            ) : (
              <p>
                I replayed the same ticket twice in a test station and checked
                that only the first scan opened the gate.
              </p>
            )}
          </div>
        ) : (
          <>
            <h3>Qualified job · Prior reply</h3>
            <p>
              The employer already answered Robin about FT-27. Both references
              belong to that conversation.
            </p>
            <Evidence label="Contact history · 3 May">
              “We have your application. Please wait for our review.”
            </Evidence>
            <p>
              <strong>Review the existing reply.</strong> Skip a second form, a
              separate email and any follow-up.
            </p>
          </>
        )}
      </div>
    </>
  );
}

function Designer({ step }: { step: number }) {
  const [sample, choose] = useState(false);
  return (
    <>
      <div className="casefile">
        <div className="eyebrow">
          <PenTool /> Studio research
        </div>
        <h2>Foldleaf Press</h2>
        <strong>Graphic design · First internship</strong>
        <p>
          Kit is a local student with one volunteer project and no portfolio
          site.
        </p>
        <Evidence label="Studio news · 1 June">
          “Our new collection of pocket maps is out today.”
        </Evidence>
        {step > 0 && (
          <Evidence current label="Internships page · 3 June">
            “Local students are welcome to email a short introduction for
            autumn. A sample is optional.”
          </Evidence>
        )}
      </div>
      <div className="assessment">
        {step === 0 ? (
          <>
            <div className="eyebrow">
              <BookOpen /> Next check
            </div>
            <h3>Is the studio open to students?</h3>
            <p>
              A launch makes the studio interesting. Look for hiring
              instructions before writing to the team.
            </p>
            <div className="match">
              <div className="eyebrow">Work sample · Volunteer project</div>
              <h3>Market map</h3>
              <p>
                Kit tested a folded map by asking a visitor to find the
                entrance.
              </p>
            </div>
          </>
        ) : (
          <>
            <div className="eyebrow">
              <Mail /> Sample note · Unsent
            </div>
            <p>
              Both the studio directory and internship page confirm the
              recruiting inbox. Kit checked for prior contact and found none.
              Pay is optional for this search.
            </p>
            <div className="letter" aria-live="polite">
              <p>Hi Foldleaf team,</p>
              <p>
                I’m a local design student. I made a map for our weekend market
                and moved the entrance label after a visitor missed it along a
                fold.
              </p>
              <p>
                {sample
                  ? "Would you like to see the layout?"
                  : "When do you review autumn introductions?"}
              </p>
              <p>Kit</p>
            </div>
            <div
              className="actions"
              role="group"
              aria-label="Choose a closing question"
            >
              <button aria-pressed={!sample} onClick={() => choose(false)}>
                Ask about timing
              </button>
              <button aria-pressed={sample} onClick={() => choose(true)}>
                Offer a sample
              </button>
            </div>
            <p>
              Check permission before sharing the map. This invitation is
              separate from a job opening.
            </p>
          </>
        )}
      </div>
    </>
  );
}

type Stage = [string, LucideIcon, string, string];
const developer: Stage[] = [
  ["Hold", CirclePause, "Check the location", "Reveal careers update"],
  ["Qualified", CircleCheck, "Compare the evidence", "Check contact history"],
  ["Blocked", Ban, "Skip the duplicate", "Try the designer story"],
];
const designer: Stage[] = [
  ["Research", BookOpen, "Look for an invitation", "Read the invitation"],
  ["Invited", CircleCheck, "Edit the introduction", "Try the feed inbox"],
];

export function Practice({ feeds }: { feeds: ReactNode }) {
  const [path, select] = useState<Path>("Developer");
  const [step, setStep] = useState(0);

  const main = useRef<HTMLDivElement>(null);
  const stages = path === "Developer" ? developer : designer;
  const [status, Icon, title, action] = stages[step];
  const focusPending = useRef(false);
  function focusHeading() {
    window.scrollTo(0, 0);
    main.current?.querySelector("h1")?.focus({ preventScroll: true });
  }
  // Focus after this transition commits, before another key can move focus.
  useLayoutEffect(() => {
    if (focusPending.current) focusHeading();
    focusPending.current = false;
  }, [path, step]);
  function open(next: Path, number = 0) {
    if (path === next && step === number) return focusHeading();
    focusPending.current = true;
    select(next);
    setStep(number);
  }

  return (
    <div className="showcase">
      <header>
        <div className="wrap bar">
          <div className="brand">
            <Radar />
            Company Watch
          </div>
          <div className="mode">
            <i />
            Interactive demo · Sample feed
          </div>
        </div>
      </header>
      <div className="wrap line practice-nav">
        <nav aria-label="Practice stories">
          {paths.map((name, i) => {
            const Symbol = symbols[i];
            return (
              <button
                key={name}
                aria-pressed={name === path}
                onClick={() => open(name)}
              >
                <Symbol />
                {name}
              </button>
            );
          })}
        </nav>
        <button aria-label="Reset demo" onClick={() => open("Developer")}>
          <RotateCcw />
          Reset<span className="reset-long"> demo</span>
        </button>
      </div>
      <div ref={main}>
        {path === "Feed inbox" && feeds}
        {path !== "Feed inbox" && (
          <main className="wrap practice">
            <div className="intro">
              <div>
                <div className="eyebrow">
                  Guided practice · {step + 1} of {stages.length}
                </div>
                <h1 tabIndex={-1}>{title}</h1>
              </div>
              <div className={"outcome " + status.toLowerCase()}>
                <Icon />
                {status}
              </div>
            </div>
            <section className="worksheet" aria-label="Practice case">
              {path === "Developer" ? (
                <Developer step={step} />
              ) : (
                <Designer step={step} />
              )}
              <div className="practice-actions">
                {step > 0 && (
                  <button
                    className="quiet"
                    onClick={() => open(path, step - 1)}
                  >
                    <ArrowLeft /> Back
                  </button>
                )}
                <button
                  className="primary"
                  onClick={() =>
                    step + 1 < stages.length
                      ? open(path, step + 1)
                      : open(path === "Developer" ? "Designer" : "Feed inbox")
                  }
                >
                  {action}
                  <ArrowRight />
                </button>
              </div>
            </section>
            <p className="practice-note">
              Sample choices only. Nothing is sent or saved.
            </p>
          </main>
        )}
      </div>
    </div>
  );
}
