import { openDiscovery } from "./jobicy.ts";
import { openProfile } from "./profile.ts";
import { openWriting } from "./writing.ts";
import type { openOllama } from "./ollama.ts";
import { openContacts } from "./contacts.ts";
import { openLeads } from "./leads.ts";
import { PGlite } from "@electric-sql/pglite";
import { createHash } from "node:crypto";
import { read } from "./feed.ts";
import type {
  Source,
  Project,
  Review,
  Entry,
  Change,
  State,
} from "../src/model.ts";
export async function openStore(
  sources: Source[],
  projects: Project[],
  dir?: string,
  writer?: ReturnType<typeof openOllama>,
) {
  const db = new PGlite(dir);
  await db.exec(`
 CREATE TABLE IF NOT EXISTS sources (url text PRIMARY KEY, company text NOT NULL);
 CREATE TABLE IF NOT EXISTS checks (n bigserial PRIMARY KEY, source text REFERENCES sources, checked timestamptz DEFAULT now(), attempts int, error text);
 CREATE TABLE IF NOT EXISTS revisions (n bigserial PRIMARY KEY, id text UNIQUE NOT NULL, source text REFERENCES sources, item text, entry jsonb, previous jsonb, seen timestamptz DEFAULT now(), review text DEFAULT 'inbox' CHECK(review IN ('inbox','saved','dismissed')));
 CREATE INDEX IF NOT EXISTS item_history ON revisions(source,item,n DESC);
 CREATE INDEX IF NOT EXISTS source_checks ON checks(source,n DESC);`);
  for (const s of sources)
    await db.query(
      "INSERT INTO sources VALUES ($1,$2) ON CONFLICT(url) DO UPDATE SET company=$2",
      [s.url, s.company],
    );
  const active = sources.map((s) => s.url);
  async function check(
    source: Source,
    load?: (url: string) => Promise<string>,
    delay?: number,
  ) {
    const result = await read(source.url, load, delay);
    return db.transaction(async (tx) => {
      await tx.query(
        "INSERT INTO checks(source,attempts,error) VALUES($1,$2,$3)",
        [source.url, result.attempts, result.error],
      );
      for (const entry of result.entries.reverse()) {
        const item = createHash("sha256").update(entry.key).digest("hex");
        const prior = (
          await tx.query<{ entry: Entry; id: string }>(
            "SELECT entry,id FROM revisions WHERE source=$1 AND item=$2 ORDER BY n DESC LIMIT 1",
            [source.url, item],
          )
        ).rows[0];
        if (
          prior &&
          prior.entry.title === entry.title &&
          prior.entry.summary === entry.summary &&
          prior.entry.url === entry.url
        )
          continue;
        const id = createHash("sha256")
          .update(
            JSON.stringify([
              source.url,
              item,
              entry.title,
              entry.summary,
              entry.url,
              prior?.id,
            ]),
          )
          .digest("hex");
        await tx.query(
          "INSERT INTO revisions(id,source,item,entry,previous) VALUES ($1,$2,$3,$4,$5) ON CONFLICT(id) DO NOTHING",
          [id, source.url, item, entry, prior?.entry ?? null],
        );
      }
      return result.error;
    });
  }
  async function state(): Promise<State> {
    const changes = (
      await db.query<Omit<Change, "seen"> & { seen: Date }>(
        `SELECT id,company,source,seen,entry,previous,review FROM revisions JOIN sources ON source=url WHERE source=ANY($1::text[]) ORDER BY n DESC`,
        [active],
      )
    ).rows.map((c) => ({ ...c, seen: c.seen.toISOString() }));
    const health = (
      await db.query<{
        source: string;
        last: Date | null;
        error: string | null;
        attempts: number;
      }>(
        `SELECT DISTINCT ON (source) source, max(checked) FILTER(WHERE error IS NULL) OVER(PARTITION BY source) AS last,error,attempts FROM checks ORDER BY source,n DESC`,
      )
    ).rows;
    return {
      projects,
      changes,
      health: sources.map((s) => {
        const h = health.find((r) => r.source === s.url);
        return {
          ...s,
          last: h?.last?.toISOString() ?? null,
          error: h?.error ?? null,
          attempts: h?.attempts ?? 0,
        };
      }),
    };
  }
  async function review(id: string, status: Review) {
    const result = await db.query(
      "UPDATE revisions SET review=$2 WHERE id=$1 AND source=ANY($3::text[])",
      [id, status, active],
    );
    return result.affectedRows === 1;
  }
  let running: Promise<void> | undefined;
  function scan() {
    if (!running)
      running = (async () => {
        for (const s of sources) await check(s);
      })().finally(() => {
        running = undefined;
      });
    return running;
  }
  return {
    profile: await openProfile(db),
    leads: await openLeads(db),
    discover: await openDiscovery(db),
    contacts: await openContacts(db),
    writing: await openWriting(db, writer),
    check,
    state,
    review,
    scan,
    close: () => db.close(),
  };
}
