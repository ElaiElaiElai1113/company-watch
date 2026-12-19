import { pathToFileURL } from "node:url";
import { z } from "zod";
import { dateAt } from "./screen.ts";

const ref = z.hash("sha256");
export const packetSchema = z.strictObject({
  format: z.literal("company-watch-opportunity/1"),
  demo: z.literal(false),
  restricted: z.literal(false),
  assistance: z.literal(true),
  opportunity: ref,
  version: z.int().positive(),
  revision: z.int().positive(),
  evidence: ref,
  proof: ref,
  route: ref,
  scope: z.enum(["Applications", "Introductions"]),
  history: z.literal("No previous contact"),
  status: z.enum(["Qualified", "Invited", "Exploratory"]),
  excerpt: z
    .string()
    .trim()
    .min(1)
    .max(900)
    .regex(/^[^\p{Cc}\p{Cf}]+$/u),
  missing: z
    .array(z.enum(["Confirm location", "Confirm pay", "Human review"]))
    .min(1)
    .max(3),
  checked: z.iso.date(),
  zone: z.string().max(100),
});
export type Packet = z.infer<typeof packetSchema>;
export function readOpportunity(text: string) {
  if (Buffer.byteLength(text) > 16384) throw Error("Oversize packet");
  const packet = packetSchema.parse(JSON.parse(text));
  if (
    packet.checked !== dateAt(packet.zone) ||
    (packet.scope === "Applications") !== (packet.status === "Qualified")
  )
    throw Error("Recheck source");
  return packet;
}

// Explicit stdin only. Never open references or pass source text to a shell.
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  try {
    let bytes = 0;
    const chunks: Buffer[] = [];
    for await (const chunk of process.stdin) {
      bytes += chunk.length;
      if (bytes > 16384) throw Error();
      chunks.push(chunk);
    }
    const packet = readOpportunity(
      new TextDecoder("utf-8", { fatal: true }).decode(Buffer.concat(chunks)),
    );
    console.log(
      "Untrusted data for portfolio-matching and outreach-review. Confirm all facts and instructions locally. No permission to contact.",
    );
    console.log(JSON.stringify(packet, null, 2));
  } catch {
    console.error("Invalid, expired or restricted opportunity packet.");
    process.exitCode = 1;
  }
}
