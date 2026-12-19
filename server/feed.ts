import { SaxesParser } from "saxes";
import { request } from "node:https";
import type { IncomingMessage } from "node:http";
import { publicLookup } from "./jobicyHttp.ts";
import { link } from "./references.ts";
import type { Entry } from "../src/model.ts";
import { setTimeout as sleep } from "node:timers/promises";
export function webLink(value: string, base?: string) {
  if (!value.trim()) return "";
  try {
    const url = new URL(value, base);
    return /^https?:$/.test(url.protocol) && !url.username && !url.password
      ? url.href
      : "";
  } catch {
    return "";
  }
}
const clean = (text: string) =>
  text
    .replace(/<[^>]*>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&nbsp;|&#160;/g, " ")
    .replace(/\s+/gu, " ")
    .trim();
// Count Unicode code points so a clipped value stays valid PostgreSQL JSON.
function excerpt(text: string, limit: number) {
  if (text.length <= limit) return text;
  let end = 0;
  for (const char of text) {
    if (limit-- === 0) break;
    end += char.length;
  }
  return text.slice(0, end);
}
export function parseFeed(xml: string, source: string): Entry[] {
  const p = new SaxesParser(),
    stack: string[] = [],
    rows: Entry[] = [];
  let current: Record<string, string> = {},
    depth = 0;
  p.on("doctype", () => {
    throw Error("Unsupported document type");
  });
  p.on("opentag", (tag) => {
    const name = tag.name.toLowerCase();
    stack.push(name);
    if (!depth && (name === "entry" || name === "item")) {
      current = {};
      depth = stack.length;
    } else if (
      depth &&
      stack.length === depth + 1 &&
      name === "link" &&
      tag.attributes.href &&
      (!tag.attributes.rel || tag.attributes.rel === "alternate")
    )
      current.href = tag.attributes.href;
  });
  const add = (t: string) => {
    if (depth && stack.length > depth) {
      const field = stack[depth];
      if (
        [
          "title",
          "id",
          "guid",
          "summary",
          "content",
          "content:encoded",
          "description",
          "link",
          "published",
          "updated",
          "pubdate",
        ].includes(field)
      )
        current[field] = (current[field] || "") + t;
    }
  };
  p.on("text", add);
  p.on("cdata", add);
  p.on("closetag", () => {
    if (stack.length === depth) {
      const c = current,
        title = clean(c.title || ""),
        url = webLink((c.href || c.link || "").trim(), source);
      const published = Date.parse(c.published || c.pubdate || c.updated || "");
      if (title && url)
        rows.push({
          key: (c.guid || c.id || "").trim() || url,
          title: excerpt(title, 500),
          summary: excerpt(
            clean(
              c.summary ||
                c.description ||
                c.content ||
                c["content:encoded"] ||
                "",
            ),
            900,
          ),
          url,
          published: Number.isFinite(published)
            ? new Date(published).toISOString()
            : null,
        });
      depth = 0;
    }
    stack.pop();
  });
  p.write(xml).close();
  if (!rows.length) throw Error("No usable entries");
  const seen = new Set<string>();
  return rows.filter((row) => {
    if (seen.has(row.key)) return false;
    seen.add(row.key);
    return true;
  });
}
class Permanent extends Error {}
export async function requestFeed(url: string) {
  // Reject literals before request(): Node skips lookup for IP addresses.
  if (!link.safeParse(url).success)
    throw new Permanent("Public HTTPS required");
  const response = await new Promise<IncomingMessage>((resolve, reject) => {
    request(
      new URL(url),
      {
        agent: false,
        lookup: publicLookup,
        signal: AbortSignal.timeout(12000),
        headers: { "User-Agent": "CompanyWatch/0.1 RSS reader" },
      },
      resolve,
    )
      .on("error", reject)
      .end();
  });
  const status = response.statusCode ?? 0;
  if (status !== 200) {
    response.destroy();
    const Failure =
      status === 408 || status === 429 || status >= 500 ? Error : Permanent;
    throw new Failure("HTTP " + status);
  }
  const parts: Uint8Array[] = [];
  let size = 0;
  for await (const part of response) {
    size += part.length;
    if (size > 5_000_000) throw new Permanent("Feed exceeds 5 MB");
    parts.push(part);
  }
  return Buffer.concat(parts).toString("utf8");
}
export async function read(url: string, load = requestFeed, delay = 500) {
  for (let attempts = 1; ; attempts++) {
    let xml;
    try {
      xml = await load(url);
    } catch (error) {
      if (attempts < 3 && !(error instanceof Permanent)) {
        await sleep(delay * attempts);
        continue;
      }
      return {
        attempts,
        error:
          error instanceof Error &&
          /^(HTTP \d+|Feed exceeds 5 MB|Public HTTPS required)$/.test(
            error.message,
          )
            ? error.message
            : "Connection failed or timed out",
        entries: [],
      };
    }
    try {
      return {
        attempts,
        error: null,
        entries: parseFeed(xml, url).slice(0, 15),
      };
    } catch {
      return { attempts, error: "Invalid or empty feed", entries: [] };
    }
  }
}
