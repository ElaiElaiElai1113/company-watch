import { request } from "node:https";
import { BlockList, isIP } from "node:net";
import { lookup } from "node:dns/promises";

// Admit only public unicast destinations. Pin the checked address for this
// one connection, retaining the original hostname for TLS and Host.
const special = new BlockList();
for (const cidr of [
  "0.0.0.0/8",
  "10.0.0.0/8",
  "100.64.0.0/10",
  "127.0.0.0/8",
  "169.254.0.0/16",
  "172.16.0.0/12",
  "192.0.0.0/24",
  "192.0.2.0/24",
  "192.88.99.0/24",
  "192.168.0.0/16",
  "198.18.0.0/15",
  "198.51.100.0/24",
  "203.0.113.0/24",
  "224.0.0.0/3",
  "2001::/23",
  "2001:db8::/32",
  "2002::/16",
  "3fff::/20",
]) {
  const [ip, bits] = cidr.split("/");
  special.addSubnet(ip, Number(bits), isIP(ip) === 4 ? "ipv4" : "ipv6");
}
export function publicAddress(ip: string) {
  return isIP(ip) === 4
    ? !special.check(ip, "ipv4")
    : isIP(ip) === 6 &&
        /^[23][\da-f]{3}:/i.test(ip) &&
        !special.check(ip, "ipv6");
}

export type Reply = { status: number; retryAfter?: string; body?: unknown };
export async function getPage(url: URL): Promise<Reply> {
  if (
    url.origin !== "https://jobicy.com" ||
    url.pathname !== "/api/jobs" ||
    url.username ||
    url.password
  )
    throw Error("Destination");
  const signal = AbortSignal.timeout(12000);
  return new Promise<Reply>((resolve, reject) => {
    const req = request(
      url,
      {
        method: "GET",
        agent: false,
        signal,
        headers: {
          Accept: "application/json",
          "User-Agent": "CompanyWatch/0.1",
        },
        lookup: (_name, _options, callback) => {
          void lookup("jobicy.com", { all: true, order: "ipv4first" })
            .then((answers) => {
              if (
                !answers.length ||
                !answers.every((a) => publicAddress(a.address))
              )
                throw Error("Destination");
              if (_options.all) callback(null, answers);
              else callback(null, answers[0].address, answers[0].family);
            })
            .catch(() => callback(Error("DNS"), "", 0));
        },
      },
      async (res) => {
        const status = res.statusCode ?? 0;
        if (status !== 200) {
          resolve({ status, retryAfter: res.headers["retry-after"] });
          res.destroy();
          return;
        }
        try {
          const parts: Buffer[] = [];
          let size = 0;
          for await (const chunk of res) {
            size += chunk.length;
            if (size > 4_000_000) throw Error("Size");
            parts.push(chunk);
          }
          resolve({
            status,
            body: JSON.parse(
              new TextDecoder("utf8", { fatal: true }).decode(
                Buffer.concat(parts),
              ),
            ),
          });
        } catch {
          res.destroy();
          if (signal.aborted) reject(signal.reason);
          else resolve({ status });
        }
      },
    );
    req.on("error", reject);
    req.end();
  });
}
