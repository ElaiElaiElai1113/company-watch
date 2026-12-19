import type { PGlite } from "@electric-sql/pglite";
import { z } from "zod";
import {
  contactDecision,
  identity,
  recordStop,
  type ContactDecision,
  type Context,
  type Stop,
} from "./contacts.ts";
import type { Lead } from "./leads.ts";
import { dateAt, hash, pay } from "./screen.ts";
import { packetSchema, type Packet } from "./opportunity.ts";
import { openOllama, type Preview, type Comparison } from "./ollama.ts";

const note = z
  .string()
  .trim()
  .min(1)
  .max(900)
  .regex(/^[^\p{Cc}\p{Cf}]+$/u);
const draftSchema = z
  .strictObject({
    body: z
      .string()
      .max(12000)
      .refine((v) => !!v.trim() && !v.includes("\0")),
    claim: note,
    proof: note,
    check: note,
    verified: z.literal(true),
    reason: note,
    questions: note.or(z.literal("")).default(""),
    verdict: z.enum(["Ready for human review", "Changes needed", "Hold"]),
    reviewed: z.boolean(),
  })
  .refine(
    (v) =>
      v.body.includes(v.claim) &&
      (v.verdict !== "Ready for human review" || v.reviewed),
  );
type Draft = z.infer<typeof draftSchema> & {
  assisted?: "Ollama";
  recorded: string;
  revision: number;
  evidence: string;
  route: string;
  leadVersion: number;
  subject: string;
  destination: string;
  source: string;
  status: string;
};

const attestation = { thread: note, actor: note, confirmed: z.literal(true) };
const eventSchema = z
  .strictObject({
    ...attestation,
    type: z.enum([
      "Sent",
      "Submitted",
      "Reply",
      "Interview",
      "Rejected",
      "Closed",
      "Automated reply",
      "Bounced",
      "Opt-out",
      "Correction",
    ]),
    receipt: note,
    occurred: z.iso.datetime({ offset: true }),
    original: note.optional(),
    interval: z.int().min(1).max(3650).nullable().optional(),
    supersedes: z.hash("sha256").optional(),
  })
  .refine(
    (e) =>
      Date.parse(e.occurred) <= Date.now() &&
      (e.type === "Correction") === !!e.supersedes &&
      (!["Sent", "Submitted"].includes(e.type) || !!e.original),
  );
type Event = z.infer<typeof eventSchema> & {
  key: string;
  recorded: string;
  channel: string;
  destination: string;
  route: string;
  eligible: boolean;
};
const reviewSchema = z.strictObject({
  ...attestation,
  reference: note,
  checked: z.iso.date(),
});
export type Desk = {
  localWriter: boolean;
  preview?: Preview;
  comparison?: Comparison;
  decision: ContactDecision;
  drafts: Draft[];
  events: Event[];
  current: boolean;
  packet?: Packet;
  error?: string;
  canCheck: boolean;
  suggestion?: string;
};
const request = z.object({
  id: z.hash("sha256"),
  leadVersion: z.int(),
  version: z.int(),
});
function reference(value: string) {
  return value.normalize("NFKC").toLowerCase().replace(/\s+/g, " ").trim();
}
function due(event: Event, zone: string, today: string) {
  const start = dateAt(zone, new Date(event.occurred));
  return (
    event.interval !== null &&
    Date.parse(today) - Date.parse(start) >= (event.interval ?? 7) * 86400000
  );
}

export async function openWriting(db: PGlite, writer = openOllama()) {
  await db.exec(`
 CREATE TABLE IF NOT EXISTS draft_versions(lead text REFERENCES leads(id),revision int,item jsonb NOT NULL,PRIMARY KEY(lead,revision));
 CREATE TABLE IF NOT EXISTS assistance_requests(lead text,revision int,route text,recorded timestamptz DEFAULT now(),result text NOT NULL, FOREIGN KEY(lead,revision) REFERENCES draft_versions(lead,revision));
 CREATE TABLE IF NOT EXISTS contact_events(n bigserial PRIMARY KEY,lead text REFERENCES leads(id),receipt text UNIQUE NOT NULL,item jsonb NOT NULL);
 CREATE INDEX IF NOT EXISTS events_by_lead ON contact_events(lead,n);
 CREATE TABLE IF NOT EXISTS thread_reviews(receipt text PRIMARY KEY REFERENCES contact_events(receipt),item jsonb NOT NULL);
 `);
  return async function writing(
    op: string,
    input: unknown,
    ctx: Context,
  ): Promise<Desk> {
    const key = request.parse(input);
    const { id, leadVersion } = key;
    return db.transaction(async (tx) => {
      let lead!: Lead, hits!: Stop[], records!: Stop[];
      const check = () =>
        contactDecision(tx, "check", key, ctx, (l, h, all) => {
          records = all;
          lead = l;
          hits = h;
        });
      let decision = await check();
      const { review } = decision;
      if (!review) throw Error("Conflict");
      const route = review.route;
      const today = dateAt(ctx.policy.timeZone);
      const recorded = new Date().toISOString();
      const drafts = (
        await tx.query<{ item: Draft }>(
          "SELECT item FROM draft_versions WHERE lead=$1 ORDER BY revision DESC",
          [id],
        )
      ).rows.map((v) => v.item);
      const events = (
        await tx.query<{ item: Event }>(
          "SELECT item FROM contact_events WHERE lead=$1 ORDER BY n DESC",
          [id],
        )
      ).rows.map((v) => v.item);
      let error: string | undefined,
        preview: Preview | undefined,
        comparison: Comparison | undefined,
        packet: Packet | undefined,
        suggestion: string | undefined;
      const active = () =>
        decision.status === "Manual draft" &&
        drafts[0]?.route === review.digest &&
        drafts[0].leadVersion === leadVersion;
      if (["save", "packet", "preview", "generate", "adopt"].includes(op)) {
        const { revision } = z.object({ revision: z.int() }).parse(input);
        if (revision !== (drafts[0]?.revision ?? 0)) throw Error("Conflict");
        const previous = drafts[0];
        const scope = hash([id, leadVersion, review.digest, revision]);
        if (
          decision.status !== "Manual draft" ||
          (op !== "save" &&
            op !== "packet" &&
            (!decision.assistance || !active()))
        ) {
          // Commit newly observed history even on a denied write.
          error =
            "Preparation stopped. Recheck evidence and contact restrictions.";
        } else if (op === "save" || op === "adopt") {
          let draft: z.infer<typeof draftSchema>;
          if (op === "adopt") {
            const {
              approval,
              proof,
              check: verification,
            } = request
              .extend({
                revision: z.int(),
                approval: z.unknown(),
                proof: note,
                check: note,
              })
              .strict()
              .parse(input);
            const { excerpt, rewrite } = writer.confirm(scope, approval);
            const claim = previous.claim.replace(excerpt, () => rewrite);
            draft = draftSchema.parse({
              claim,
              body: previous.body.replace(previous.claim, () => claim),
              proof,
              check: verification,
              verified: true,
              reason: "Reviewed Ollama suggestion",
              questions: previous.questions,
              reviewed: false,
              verdict: "Changes needed",
            });
          } else {
            draft = request
              .extend({ revision: z.int(), draft: draftSchema })
              .strict()
              .parse(input).draft;
          }
          const item: Draft = {
            ...draft,
            assisted:
              op === "adopt"
                ? "Ollama"
                : active()
                  ? previous.assisted
                  : undefined,
            revision: revision + 1,
            recorded,
            leadVersion,
            evidence: review.evidence,
            route: review.digest,
            subject: route.subject,
            destination: route.destination,
            source: lead.reviews![0].facts.official,
            status: decision.screening,
          };
          await tx.query("INSERT INTO draft_versions VALUES($1,$2,$3)", [
            id,
            item.revision,
            item,
          ]);
          drafts.unshift(item);
        } else if (op === "preview" || op === "generate") {
          const { selection } = request
            .extend({ revision: z.int(), selection: z.unknown() })
            .strict()
            .parse(input);
          if (op === "preview") {
            preview = writer.preview(scope, previous.claim, selection);
          } else {
            const result = await writer.generate(
              scope,
              previous.claim,
              selection,
              async () => {
                decision = await check();
                return decision.assistance && active();
              },
            );
            decision = await check();
            if (!decision.assistance || !active())
              error = "Preparation stopped. Recheck contact restrictions.";
            else if (result.error) error = result.error;
            else comparison = result.comparison;
            await tx.query(
              "INSERT INTO assistance_requests(lead,revision,route,result) VALUES($1,$2,$3,$4)",
              [
                id,
                revision,
                review.digest,
                comparison ? "Ollama suggestion" : "No suggestion",
              ],
            );
          }
        } else {
          request
            .extend({ revision: z.int(), share: z.literal(true) })
            .strict()
            .parse(input);
          const draft = drafts[0];
          if (
            !active() ||
            !decision.assistance ||
            draft.verdict !== "Ready for human review"
          )
            throw Error();
          const facts = lead.reviews![0].facts;
          packet = packetSchema.parse({
            format: "company-watch-opportunity/1",
            demo: false,
            restricted: false,
            assistance: true,
            opportunity: id,
            version: leadVersion,
            revision,
            evidence: review.evidence,
            proof: hash([id, revision, draft.claim, draft.check, draft.proof]),
            route: review.digest,
            scope: route.purpose,
            history: route.history,
            status: decision.screening,
            excerpt: draft.claim,
            missing: [
              ...(facts.location === "Unknown" ? ["Confirm location"] : []),
              ...(pay(facts, ctx.policy, today).missing ? ["Confirm pay"] : []),
              "Human review",
            ],
            checked: today,
            zone: ctx.policy.timeZone,
          });
        }
      } else if (op === "event") {
        const { event } = request
          .extend({ event: eventSchema })
          .strict()
          .parse(input);
        const receipt = hash(reference(event.receipt));
        if (
          (event.type === "Sent" && route.channel !== "Email") ||
          (event.type === "Submitted" && route.channel !== "Form") ||
          (event.supersedes &&
            !events.some((v) => v.key === event.supersedes)) ||
          records.some(
            (v) => reference(v.reference) === reference(event.receipt),
          ) ||
          (
            await tx.query("SELECT 1 FROM contact_events WHERE receipt=$1", [
              receipt,
            ])
          ).rows.length
        )
          throw Error("Conflict");
        const item: Event = {
          ...event,
          key: receipt,
          recorded,
          route: review.digest,
          channel: route.channel,
          destination: route.destination,
          eligible:
            event.type === "Sent" &&
            lead.kind === "Invitation" &&
            !decision.connected &&
            decision.status === "Manual draft" &&
            events.length === 0,
        };
        await tx.query(
          "INSERT INTO contact_events(lead,receipt,item) VALUES($1,$2,$3)",
          [id, receipt, item],
        );
        events.unshift(item);
        const status: Stop["status"] =
          event.type === "Submitted"
            ? "Applied"
            : event.type === "Correction"
              ? "Pending"
              : event.type === "Bounced" ||
                  event.type === "Opt-out" ||
                  event.type === "Sent"
                ? event.type
                : "Reply";
        await recordStop(tx, {
          ...identity(lead.company, route),
          reference: event.receipt,
          checked: dateAt(ctx.policy.timeZone, new Date(event.occurred)),
          status,
        });
        decision = await check();
      } else if (op !== "checkin" && op !== "load") throw Error();

      // This never reopens first contact. A fresh review addresses only the original conversation.
      const sent = events[0];
      let canCheck =
        events.length === 1 &&
        sent.eligible &&
        !decision.connected &&
        !lead.dismissed &&
        ["Invited", "Exploratory"].includes(decision.screening) &&
        sent.route === review.digest &&
        hits.length === 1 &&
        records.filter(
          (v) => reference(v.reference) === reference(sent.receipt),
        ).length === 1 &&
        hits[0].status === "Sent" &&
        hits[0].reference === sent.receipt &&
        due(sent, ctx.policy.timeZone, today) &&
        !(
          await tx.query("SELECT 1 FROM thread_reviews WHERE receipt=$1", [
            sent.key,
          ])
        ).rows.length;
      if (op === "checkin") {
        const { review: thread } = request
          .extend({ review: reviewSchema })
          .strict()
          .parse(input);
        if (
          !canCheck ||
          thread.checked !== today ||
          thread.thread !== sent.thread
        )
          throw Error("Conflict");
        await tx.query("INSERT INTO thread_reviews VALUES($1,$2)", [
          sent.key,
          { ...thread, recorded, leadVersion },
        ]);
        canCheck = false;
        suggestion =
          "Consider one check-in in the same thread only. Separate permission is required. Nothing was sent or scheduled.";
      }
      return {
        localWriter: decision.assistance && writer.enabled,
        preview,
        comparison,
        decision,
        drafts,
        events,
        current: active(),
        packet,
        error,
        suggestion,
        canCheck,
      };
    });
  };
}
