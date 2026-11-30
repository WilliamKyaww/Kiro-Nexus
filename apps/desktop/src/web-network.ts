import { randomBytes } from "node:crypto";
import { lookup } from "node:dns/promises";
import { createServer } from "node:http";
import { BlockList, connect, isIPv4, type Socket } from "node:net";
import { networkInterfaces } from "node:os";

const blocked = new BlockList();
for (const [base, bits] of [
  ["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16],
  ["172.16.0.0", 12], ["192.0.0.0", 24], ["192.0.2.0", 24], ["192.88.99.0", 24], ["192.168.0.0", 16],
  ["198.18.0.0", 15], ["198.51.100.0", 24], ["203.0.113.0", 24], ["224.0.0.0", 4], ["240.0.0.0", 4],
] as const) blocked.addSubnet(base, bits, "ipv4");

export function publicAddress(ip: string): boolean {
  if (!isIPv4(ip) || blocked.check(ip, "ipv4")) return false;
  for (const group of Object.values(networkInterfaces())) for (const local of group ?? []) {
    if (local.family !== "IPv4") continue;
    const candidate = ip.split(".").map(Number), mask = local.netmask.split(".").map(Number);
    if (local.address.split(".").every((part, i) => (Number(part) & mask[i]!) === (candidate[i]! & mask[i]!))) return false;
  }
  return true;
}
export function webUrl(input: unknown): URL | null {
  if (typeof input !== "string" || input.length > 8192) return null;
  try {
    const url = new URL(input);
    const host = url.hostname.toLowerCase().replace(/\.$/, "");
    if (url.protocol !== "https:" || url.port || url.username || url.password || !host.includes(".") ||
        /(^|\.)(localhost|local|internal|home|lan)$/.test(host) || host.includes(":") || (isIPv4(host) && !publicAddress(host))) return null;
    return url;
  } catch { return null; }
}
export async function publicDestination(host: string) {
  const addresses = isIPv4(host) ? [{ address: host }] : await lookup(host, { family: 4, all: true });
  if (!addresses.length || addresses.some(a => !publicAddress(a.address))) throw new Error("This destination is outside public web browsing.");
  return addresses[0]!.address;
}

/** The guest's HTTPS tunnel connects to the checked numeric address. Chromium
 * still verifies TLS against the original hostname. No Nexus session uses it. */
export async function createWebProxy() {
  const password = randomBytes(24).toString("hex");
  const auth = "Basic " + Buffer.from("nexus-web:" + password).toString("base64");
  const sockets = new Set<Socket>();
  const server = createServer((_req, res) => { res.writeHead(403); res.end(); });
  let closed = false;
  server.on("connection", socket => {
    sockets.add(socket); socket.on("close", () => sockets.delete(socket));
    socket.on("error", () => socket.destroy()); socket.setTimeout(60000, () => socket.destroy());
  });
  server.on("connect", async (req, client, head) => {
    if (req.headers["proxy-authorization"] !== auth) {
      client.end('HTTP/1.1 407 Proxy Authentication Required\r\nProxy-Authenticate: Basic realm="Nexus web"\r\nConnection: close\r\n\r\n'); return;
    }
    const match = /^([a-z0-9.-]+):443$/i.exec(req.url ?? "");
    const url = match && webUrl("https://" + match[1]);
    if (!url || closed) { client.end("HTTP/1.1 403 Forbidden\r\n\r\n"); return; }
    try {
      const address = await publicDestination(url.hostname);
      if (closed || client.destroyed) return;
      const remote = connect({ host: address, port: 443 });
      sockets.add(remote);
      remote.on("connect", () => {
        client.write("HTTP/1.1 200 Connection Established\r\n\r\n");
        if (head.length) remote.write(head);
        client.pipe(remote); remote.pipe(client);
      });
      remote.setTimeout(60000, () => remote.destroy());
      remote.on("close", () => { sockets.delete(remote); client.destroy(); });
      remote.on("error", () => { remote.destroy(); client.destroy(); });
      client.on("close", () => remote.destroy());
    } catch { client.end("HTTP/1.1 403 Forbidden\r\n\r\n"); }
  });
  await new Promise<void>((ok, fail) => { server.once("error", fail); server.listen(0, "127.0.0.1", ok); });
  const address = server.address();
  if (!address || typeof address === "string") { server.close(); throw new Error("Could not initialise the web session."); }
  return { port: address.port, password, close() {
    closed = true; for (const socket of sockets) socket.destroy(); server.close();
  } };
}
