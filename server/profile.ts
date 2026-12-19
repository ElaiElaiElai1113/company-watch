import type { PGlite } from "@electric-sql/pglite";
import { z } from "zod";
import {
  priorities,
  engagements,
  arrangements,
  origins,
  periods,
} from "../src/profile.ts";
import { link } from "./references.ts";
import { professions, stages } from "../src/professions.ts";

export const amount = z
  .string()
  .regex(/^\d{1,12}(?:\.\d{1,8})?$/)
  .refine((x) => Number(x) > 0);
export const iso = z.string().regex(/^[A-Z]{3}$/);
export const zone = z.string().refine((v) => {
  try {
    new Intl.DateTimeFormat("en", { timeZone: v });
    return true;
  } catch {
    return false;
  }
});
const text = z
  .string()
  .trim()
  .max(900)
  .regex(/^[^\p{Cc}\p{Cf}]*$/u);
const priority = z.enum(priorities).default("Undecided");
const entry = (schema: z.ZodType<string> = text.max(180)) =>
  z
    .strictObject({
      value: schema.or(z.literal("")).default(""),
      priority,
    })
    .refine((x) => !!x.value || x.priority === "Undecided")
    .prefault({});
export const preferences = z.strictObject({
  role: entry(),
  engagement: entry(z.enum(engagements)),
  location: entry(),
  rights: entry(),
  arrangement: entry(z.enum(arrangements)),
  zone: entry(zone),
  pay: z
    .strictObject({
      currency: iso.or(z.literal("")).default(""),
      period: z.enum(periods).default("hour"),
      inclusive: z.boolean().default(false),
      value: amount.or(z.literal("")).default(""),
      priority,
    })
    .refine(
      (v) =>
        (!v.value || v.currency) && (v.value || v.priority === "Undecided"),
    )
    .prefault({}),
});
const example = z.strictObject({
  origin: z.enum(origins),
  task: text.min(1),
  action: text.min(1),
  result: text.min(1),
  link: link.or(z.literal("")).default(""),
  verified: z.boolean().default(false),
  share: z.boolean().default(false),
});
export const profileSchema = z.strictObject({
  // Guidance does not participate in screening or invalidate past decisions.
  profession: z.enum(professions).default("Custom role"),
  stage: z.enum(stages).default("Choose later"),
  preferences: preferences.prefault({}),
  examples: z.array(example).max(20).default([]),
});
export type Profile = z.infer<typeof profileSchema>;
export type Preferences = Profile["preferences"];
export type SavedProfile = {
  profile: Profile;
  version: number;
  revision: number;
};

export async function openProfile(db: PGlite) {
  await db.exec(
    "CREATE TABLE IF NOT EXISTS career_profile(singleton bool PRIMARY KEY CHECK(singleton), version int NOT NULL, revision int NOT NULL, profile jsonb NOT NULL)",
  );
  async function load(): Promise<SavedProfile> {
    const row = (
      await db.query<SavedProfile>(
        "SELECT version,revision,profile FROM career_profile",
      )
    ).rows[0];
    return row
      ? { ...row, profile: profileSchema.parse(row.profile) }
      : { profile: profileSchema.parse({}), version: 0, revision: 0 };
  }
  async function save(raw: unknown, locked: boolean) {
    const { profile, version } = z
      .strictObject({ profile: profileSchema, version: z.int().nonnegative() })
      .parse(raw);
    const before = await load();
    if (version !== before.version) throw Error("Conflict");
    const p = profile.preferences;
    if (locked && (p.pay.value || p.pay.currency || p.zone.value))
      throw Error("Configured rules");
    const revision =
      before.revision +
      Number(JSON.stringify(p) !== JSON.stringify(before.profile.preferences));
    const change =
      version === 0
        ? await db.query(
            "INSERT INTO career_profile VALUES(true,1,$1,$2) ON CONFLICT DO NOTHING",
            [revision, profile],
          )
        : await db.query(
            "UPDATE career_profile SET version=version+1,revision=$1,profile=$2 WHERE version=$3",
            [revision, profile, version],
          );
    if (!change.affectedRows) throw Error("Conflict");
    return { profile, version: version + 1, revision };
  }
  return { load, save };
}
