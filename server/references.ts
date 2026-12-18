import { isIP } from "node:net";
import { z } from "zod";
export const link = z
  .string()
  .trim()
  .max(2048)
  .refine((raw) => {
    try {
      const u = new URL(raw);
      return (
        /^https:\/\//i.test(raw) &&
        !/[\\\s]/.test(raw) &&
        !u.username &&
        !u.password &&
        !u.port &&
        !isIP(u.hostname) &&
        /^(?:[a-z0-9-]+\.)+[a-z]{2,}$/.test(u.hostname) &&
        !/\.(?:localhost|local|internal)$/.test(u.hostname)
      );
    } catch {
      return false;
    }
  });
export function paused(u: string, blocks: string[]) {
  const host = new URL(u).hostname.replace(/\.$/, "");
  return blocks.some((b) => host === b || host.endsWith("." + b));
}
