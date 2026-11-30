import { createRequire } from "node:module";
import { mkdir, rm, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { _electron as electron, expect, test } from "@playwright/test";
import { launchUrl, startService, tempDir } from "./support";

test("web build opens a web reference in a separate browser tab and keeps the work surface", async ({ page, context }) => {
  const base = await tempDir("nexus-web-fallback-"), ws = join(base, "vault");
  await mkdir(ws); await writeFile(join(ws, "Guide.md"), "[Field guide](https://field.example.test/guide)");
  const svc = await startService(join(base, "profile"), ws);
  try {
    await context.route("https://field.example.test/**", route => route.fulfill({ contentType: "text/html", body: "<h1>Fictional guide</h1>" }));
    await page.goto(await launchUrl(svc)); await page.goto(`http://127.0.0.1:${svc.port}/notes?path=Guide.md`);
    const popup = context.waitForEvent("page");
    await page.getByRole("link", { name: "Field guide" }).click();
    await expect((await popup).getByRole("heading", { name: "Fictional guide" })).toBeVisible();
    await expect(page).toHaveURL(/path=Guide.md/);
  } finally { await svc.stop(); await rm(base, { recursive: true, force: true }); }
});

test("isolated desktop web pane keeps the note, handles restrictions and disposes its guest", async () => {
  const base = await tempDir("nexus-web-pane-"), ws = join(base, "vault");
  await mkdir(ws);
  await writeFile(join(ws, "Guide.md"), "# Guide\n\n[Field guide](https://field.example.test/guide)");
  const env = { ...process.env, NEXUS_PROFILE_DIR: join(base, "profile"), NEXUS_WORKSPACE: ws } as Record<string, string>;
  delete env.ELECTRON_RUN_AS_NODE;
  const app = await electron.launch({ executablePath: createRequire(import.meta.url)("electron") as string, args: [resolve("apps/desktop/dist/main.cjs")], env });
  try {
    const win = await app.firstWindow();
    await app.evaluate(({ app, shell }) => {
      // A fictional HTTPS origin handled in memory. No remote website or system browser is contacted.
      const dns = process.getBuiltinModule("node:dns/promises") as typeof import("node:dns/promises");
      const original = dns.lookup;
      dns.lookup = ((host: string, ...rest: unknown[]) => host === "field.example.test" ? Promise.resolve([{ address: "8.8.8.8", family: 4 }]) :
        Reflect.apply(original, dns, [host, ...rest])) as typeof original;
      shell.openExternal = async url => { (globalThis as { openedUrl?: string }).openedUrl = url; };
      app.on("session-created", session => {
        if (session.getStoragePath()) return;
        let reads = 0;
        session.protocol.handle("https", r => {
          if (new URL(r.url).hostname !== "field.example.test") return new Response("Unexpected destination", { status: 404 });
          reads++;
          return new Response("<h1>Fictional guide</h1>", { status: reads === 1 ? 403 : 200, headers: { "content-type": "text/html" } });
        });
      });
    });
    await win.getByRole("navigation", { name: "Sections" }).getByRole("link", { name: "Notes" }).click();
    await win.getByTitle("Guide.md", { exact: true }).click();
    await win.getByRole("button", { name: "Edit", exact: true }).click();
    const input = win.getByRole("textbox", { name: /Markdown for/ });
    await input.fill((await input.inputValue()) + "\n\nUnsaved field note.");
    await win.getByRole("button", { name: "Split", exact: true }).click();
    await win.getByRole("link", { name: "Field guide", exact: true }).click();
    const pane = win.getByRole("complementary", { name: "Web pane" });
    await expect(pane).toContainText("https://field.example.test");
    await expect(pane).toContainText("HTTP 403");
    await pane.getByRole("button", { name: "Retry" }).click(); await expect(pane.getByText(/HTTP 403/)).toHaveCount(0);
    const security = await app.evaluate(async ({ webContents, BrowserWindow }) => {
      const owner = BrowserWindow.getAllWindows()[0]!.webContents;
      const guest = webContents.getAllWebContents().find(wc => wc !== owner && !wc.session.getStoragePath())!;
      const prefs = (guest as unknown as { getLastWebPreferences(): Electron.WebPreferences }).getLastWebPreferences();
      return { separate: guest.session !== owner.session, sandbox: prefs.sandbox, isolated: prefs.contextIsolation, node: prefs.nodeIntegration,
        network: prefs.webSecurity, bridge: await guest.executeJavaScript("typeof window.nexusNative"), title: await guest.executeJavaScript("document.querySelector('h1')?.textContent"),
        local: await guest.executeJavaScript("fetch(" + JSON.stringify(owner.getURL().split("/").slice(0, 3).join("/") + "/api/v1/workspace") + ").then(()=>'reached',()=>'blocked')") };
    });
    expect(security).toEqual({ separate: true, sandbox: true, isolated: true, node: false, network: true, bridge: "undefined", title: "Fictional guide", local: "blocked" });
    await pane.getByRole("button", { name: "Open in system browser" }).click();
    await expect.poll(() => app.evaluate(() => (globalThis as { openedUrl?: string }).openedUrl)).toBe("https://field.example.test/guide");
    await win.getByRole("button", { name: "New folder", exact: true }).click();
    await expect.poll(() => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.contentView.children.at(-1)?.getVisible())).toBe(false);
    await win.getByRole("button", { name: "Cancel", exact: true }).click();
    await pane.getByRole("button", { name: "Close web pane" }).click();
    await expect(pane).toHaveCount(0);
    await expect(input).toHaveValue(/Unsaved field note/);
    await expect.poll(() => app.evaluate(({ webContents }) => webContents.getAllWebContents().filter(w => !w.session.getStoragePath()).length)).toBe(0);
    // The isolation assertions above require a dirty note. Leave the editor
    // before quitting so the normal unsaved-work confirmation does not block teardown.
    await win.getByRole("navigation", { name: "Sections" }).getByRole("link", { name: "Projects" }).click();
  } finally {
    await app.evaluate(({ BrowserWindow }) => { for (const win of BrowserWindow.getAllWindows()) win.destroy(); }).catch(() => {});
    await app.close().catch(() => {}); await rm(base, { recursive: true, force: true });
  }
});
