import { connect } from "node:net";
import { expect, it } from "vitest";
import { createWebProxy, publicAddress, webUrl } from "../../apps/desktop/src/web-network";

it("accepts public HTTPS URLs and refuses other schemes, credentials, LAN and reserved addresses", () => {
  expect(webUrl("https://fictional.example.test/guide")?.pathname).toBe("/guide");
  for (const url of ["http://example.test", "file:///C:/", "https://localhost/", "https://127.0.0.1", "https://host.local",
    "https://u:p@example.test", "https://example.test:8443", "https://[::1]/", "https://0x7f000001/"]) expect(webUrl(url)).toBeNull();
  for (const ip of ["10.1.2.3", "172.16.0.2", "192.168.2.3", "169.254.0.1", "100.64.0.2", "0.0.0.0", "::1"]) expect(publicAddress(ip)).toBe(false);
});
it("the loopback tunnel requires its ephemeral credential and refuses a private destination even with it", async () => {
  const proxy = await createWebProxy();
  const probe = (credential: string) => new Promise<string>((resolve, reject) => {
    const socket = connect(proxy.port, "127.0.0.1", () => socket.write("CONNECT 127.0.0.1:443 HTTP/1.1\r\nHost: 127.0.0.1:443\r\n" + credential + "\r\n"));
    socket.once("error", reject); socket.once("data", bytes => { socket.destroy(); resolve(bytes.toString()); });
  });
  try {
    expect(await probe("")).toContain("407");
    expect(await probe("Proxy-Authorization: Basic " + Buffer.from("nexus-web:" + proxy.password).toString("base64") + "\r\n")).toContain("403");
  } finally { proxy.close(); }
});
