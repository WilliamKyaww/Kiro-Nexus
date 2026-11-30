import { mkdir, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { apiSession, launchUrl, startService, tempDir, type Service } from "./support";
import { fictionalPdf } from "./pdf-fixture";

let base: string, ws: string, svc: Service, api: Awaited<ReturnType<typeof apiSession>>, workspaceId: string;
test("static HTML shows formatting without navigation, script, forms or resource requests", async ({ page }) => {
  const url = "https://fictional.invalid/fixture";
  const html = '<h1>Survey</h1><p><b>Coast</b></p><script>document.title="Executed"</script>' +
    `<img src="${url}"><iframe src="${url}"></iframe><a href="${url}">Reference</a><form action="${url}"><input></form>`;
  let requests = 0;
  await page.route("https://fictional.invalid/**", route => { requests++; return route.abort(); });
  await writeFile(join(ws, "report.html"), html);
  await page.goto(`http://127.0.0.1:${svc.port}/notes?file=report.html`);
  await expect(page.locator(".file-source")).toHaveText(html);
  await page.getByRole("button", { name: "Reading" }).click();
  const reading = page.getByRole("article", { name: "Static HTML" });
  await expect(reading.getByRole("heading", { name: "Survey" })).toBeVisible();
  await expect(reading.locator("b")).toHaveText("Coast");
  await expect(reading.locator("script, iframe, img, a, form, input")).toHaveCount(0);
  expect(requests).toBe(0);
  expect(await page.title()).not.toBe("Executed");
  expect(await readFile(join(ws, "report.html"), "utf8")).toBe(html);
});
test("PDF pages have readable content, keyboard navigation, zoom and a corrupt-file fallback", async ({ page }) => {
  const data = fictionalPdf();
  await writeFile(join(ws, "brief.pdf"), data);
  await page.goto(`http://127.0.0.1:${svc.port}/notes?file=brief.pdf`);
  await page.getByText("Page text", { exact: true }).click();
  await expect(page.getByText("Cove survey", { exact: true })).toBeVisible();
  expect(await page.locator(".pdf-surface canvas").evaluate(element => {
    const canvas = element as HTMLCanvasElement;
    const pixels = canvas.getContext("2d")!.getImageData(0, 0, canvas.width, canvas.height).data;
    return pixels.some((colour, index) => index % 4 === 0 && colour < 100 && pixels[index + 3] === 255);
  })).toBe(true);
  await page.getByRole("button", { name: "Next page" }).press("Enter");
  await expect(page.getByText("Harbour findings", { exact: true })).toBeAttached();
  await page.getByRole("button", { name: "Zoom in" }).click();
  await expect(page.getByText("125%")).toBeVisible();
  await expect(page.getByRole("img", { name: "PDF page 2" })).toHaveAttribute("width", "375");
  await page.getByRole("button", { name: "Previous page" }).click();
  await expect(page.getByText("Cove survey", { exact: true })).toBeAttached();
  const pending = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download" }).click();
  expect(await readFile((await (await pending).path())!)).toEqual(data);
  await writeFile(join(ws, "brief.pdf"), "corrupt");
  await page.getByRole("button", { name: "Refresh" }).click();
  await expect(page.getByRole("alert")).toContainText("could not be opened");
});
test.beforeEach(async ({ page }) => {
  base = await tempDir("nexus-attachments-"); ws = join(base, "ws");
  await mkdir(join(ws, "Files"), { recursive: true });
  await writeFile(join(ws, "Files", "Field.txt"), "First fictional line.\r\n");
  await writeFile(join(ws, "Index.md"), "# Index\n\n[Field log](Files/Field.txt)");
  svc = await startService(join(base, "profile"), ws);
  api = await apiSession(svc);
  workspaceId = (await api("GET", "/workspace")).body.workspace.workspaceId;
  await page.goto(await launchUrl(svc));
  await page.goto(`http://127.0.0.1:${svc.port}/notes?path=Index.md`);
});
test.afterEach(async () => { await svc?.stop(); await rm(base, { recursive: true, force: true }); });

test("open from tree and note, refresh and download the exact read-only file", async ({ page }) => {
  const file = "Files/Field.txt";
  const tree = page.getByRole("list", { name: "Note files", exact: true });
  await expect(tree.getByTitle(file)).toHaveCount(0);
  await page.getByLabel("Attachments", { exact: true }).check();
  await tree.getByTitle(file).click();
  const preview = page.getByRole("region", { name: "File preview: " + file });
  await expect(preview).toContainText("First fictional line.");
  const original = Buffer.from("Updated fictional line.\r\n", "utf8");
  await writeFile(join(ws, file), original);
  await preview.getByRole("button", { name: "Refresh" }).click();
  await expect(preview).toContainText("Updated fictional line.");
  const pending = page.waitForEvent("download");
  await preview.getByRole("button", { name: "Download" }).click();
  const download = await pending;
  expect(download.suggestedFilename()).toBe("Field.txt");
  expect(await readFile((await download.path())!)).toEqual(original);
  await tree.getByTitle("Index.md").click();
  await page.getByRole("link", { name: "Field log" }).click();
  await expect(preview).toContainText("Updated fictional line.");
  expect(await readFile(join(ws, file))).toEqual(original);
});

test("bounded previews distinguish oversized, unsupported, invalid and empty files", async ({ page }) => {
  for (const [name, data, message] of [
    ["large.txt", Buffer.alloc(1024 * 1024 + 1), "too large to preview"], ["empty.txt", Buffer.alloc(0), "file is empty"],
    ["invalid.txt", Buffer.from([255, 255]), "not valid UTF-8"], ["unknown.bin", Buffer.from([0, 1]), "Preview unavailable"],
  ] as const) {
    await writeFile(join(ws, name), data);
    await page.goto(`http://127.0.0.1:${svc.port}/notes?file=${name}`);
    await expect(page.getByRole("region", { name: "File preview: " + name })).toContainText(message);
  }
});

test("code is inert and JSON reading keeps the original keys and numeric tokens", async ({ page }) => {
  const visit = (path: string) => page.goto(`http://127.0.0.1:${svc.port}/notes?file=${path}`);
  for (const ext of ["ts", "py", "css"]) {
    const code = "  console.log('fictional fixture')\n";
    await writeFile(join(ws, "sample." + ext), code);
    await visit("sample." + ext);
    expect(await page.locator(".file-source").textContent()).toBe(code);
  }
  const json = '{"z":12345678901234567890,"a":1.50,"z":false}';
  await writeFile(join(ws, "values.json"), json);
  await visit("values.json");
  await expect(page.locator(".file-source")).toHaveText('{\n  "z": 12345678901234567890,\n  "a": 1.50,\n  "z": false\n}');
  await page.getByRole("button", { name: "Source", exact: true }).click();
  expect(await page.locator(".file-source").textContent()).toBe(json);
  expect(await readFile(join(ws, "values.json"), "utf8")).toBe(json);
  await writeFile(join(ws, "values.json"), "{invalid");
  await page.getByRole("button", { name: "Refresh" }).click();
  await expect(page.getByText("Invalid JSON. Showing the original text.")).toBeVisible();
});

test("file routes require a session and refuse hidden, external and note-write targets", async () => {
  const outside = join(base, "outside");
  await mkdir(outside); await writeFile(join(outside, "fictional.txt"), "Outside");
  await writeFile(join(outside, "fictional.md"), "# Outside");
  await symlink(outside, join(ws, "Linked"), "junction");
  const url = (path: string) => "/files/content?" + new URLSearchParams({ path, workspaceId, mode: "info" });
  expect((await fetch(`http://127.0.0.1:${svc.port}/api/v1` + url("Files/Field.txt"))).status).toBe(401);
  for (const path of [".nexus/workspace.json", "../outside/fictional.txt", "Linked/fictional.txt", "Index.md"]) {
    expect((await api("GET", url(path))).status).toBe(400);
  }
  expect((await api("GET", "/files")).body.files).toEqual(["Files/Field.txt"]);
  expect((await api("PUT", "/notes/content", { path: "Files/Field.txt", content: "Modified", baseRevision: "fake" })).status).toBe(400);
  expect((await api("GET", "/notes/content?path=Files%2FField.txt")).status).toBe(400);
  expect((await api("GET", "/notes/content?path=Linked%2Ffictional.md")).status).toBe(400);
  expect((await api("GET", "/search?q=fictional")).body.results).toEqual([]);
});

test("CSV reading handles quoted records, bounded rows and literal formulas", async ({ page }) => {
  const source = 'Name,Comment,Value,\r\nCove,"Comma, ""quote""\nand line",=3+2,\r\n' + "X,Y,1,\n".repeat(1000);
  await writeFile(join(ws, "table.csv"), source);
  await page.goto(`http://127.0.0.1:${svc.port}/notes?file=table.csv`);
  const region = page.getByRole("region", { name: "CSV table" });
  await expect(region.getByRole("row")).toHaveCount(1000);
  const cells = region.getByRole("row").nth(1).getByRole("cell");
  expect(await cells.allTextContents()).toEqual(["Cove", 'Comma, "quote"\nand line', "=3+2", ""]);
  await expect(page.getByRole("status").filter({ hasText: "1,000 rows" })).toBeVisible();
  await region.focus(); await region.press("PageDown"); await expect(region).toBeFocused();
  await page.getByRole("button", { name: "Source", exact: true }).click();
  expect(await page.locator(".file-source").textContent()).toBe(source);
  expect(await readFile(join(ws, "table.csv"), "utf8")).toBe(source);
});

test("PNG and simple SVG render, external SVG references stay inert, and Back restores the note draft", async ({ page }) => {
  await writeFile(join(ws, "dot.png"), Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a9U0AAAAASUVORK5CYII=", "base64"));
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="30" height="30"><circle cx="15" cy="15" r="10"/></svg>';
  await writeFile(join(ws, "shape.svg"), svg);
  await writeFile(join(ws, "external.svg"), svg.replace("<circle", '<image href="https://fictional.invalid/image.png"/><circle'));
  let requests = 0;
  await page.route("https://fictional.invalid/**", route => { requests++; return route.abort(); });
  await page.getByRole("button", { name: "Edit", exact: true }).click();
  const editor = page.getByRole("textbox", { name: "Markdown for Index.md" });
  await editor.fill("# My draft");
  await page.getByLabel("Attachments", { exact: true }).check();
  for (const name of ["dot.png", "shape.svg"]) {
    await page.getByRole("link", { name, exact: true }).click();
    const img = page.getByRole("img", { name, exact: true });
    await expect.poll(() => img.evaluate(e => (e as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
  }
  await page.getByRole("link", { name: "external.svg", exact: true }).click();
  await expect(page.locator(".file-source")).toContainText("fictional.invalid");
  expect(requests).toBe(0);
  await page.goBack(); await page.goBack(); await page.goBack();
  await expect(editor).toHaveValue("# My draft");
});
