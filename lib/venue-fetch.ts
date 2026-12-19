import { lookup } from "node:dns";
import ipaddr from "ipaddr.js";
import { Agent, fetch as request } from "undici";

export function safeUrl(url: string): boolean {
  try {
    const u = new URL(url);
    return /^https?:$/.test(u.protocol) && !u.port && !u.username && !u.password &&
      /\.[a-z]{2,}$/i.test(u.hostname) && !/localhost|\.local$|\.internal$/i.test(u.hostname);
  } catch {
    return false;
  }
}

export function publicAddress(address: string): boolean {
  const ip = ipaddr.parse(address);
  return ip.range() === "unicast" && (ip.kind() === "ipv4" || (ip.toByteArray()[0] & 0xe0) === 0x20);
}

// Filter the actual socket lookup. A separate DNS preflight would allow a second,
// different answer between validation and connection. Keep TLS hostname checks intact.
const dispatcher = new Agent({
  connections: 3,
  connect: {
    lookup(host, options, callback) {
      lookup(host, { ...options, all: true }, (error, addresses) => {
        if (error) return callback(error, "", 0);
        const allowed = addresses.filter(({ address }) => publicAddress(address));
        if (!allowed.length) return callback(new Error("No public address"), "", 0);
        if (options.all) return callback(null, allowed);
        callback(null, allowed[0].address, allowed[0].family);
      });
    },
  },
});

export const venueTransport = {
  get(url: string, headers: Record<string, string>, signal: AbortSignal) {
    return request(url, { dispatcher, headers, signal, redirect: "manual" });
  },
};

export async function venueFetch(url: string, headers: Record<string, string>, signal: AbortSignal, limit: number) {
  for (let hop = 0; hop <= 5 && safeUrl(url); hop++) {
    const res = await venueTransport.get(url, headers, signal);
    const location = res.headers.get("location");
    if (location && [301, 302, 303, 307, 308].includes(res.status)) {
      await res.body?.cancel();
      url = new URL(location, url).href;
      continue;
    }
    const chunks: Buffer[] = [];
    let remaining = limit;
    if (res.body) {
      for await (const chunk of res.body) {
        chunks.push(Buffer.from(chunk.subarray(0, remaining)));
        remaining -= chunk.length;
        if (remaining <= 0) break;
      }
    }
    return { ok: res.ok, headers: res.headers, url, text: Buffer.concat(chunks).toString() };
  }
  throw new Error("Invalid venue destination or too many redirects");
}
