// The Keys page and the chat playground (nexus-refresh, DEC-045 and DEC-046), with the provider
// test double (a labelled fixture, not AI). Every key is fake; catalogue providers are switched
// off so no request reaches a real provider.
import { readFile, readdir, rm, stat } from "node:fs/promises";
import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { startProviderDouble, type ProviderDouble } from "../../tools/provider-double/server.mjs";
import { apiSession, launchUrl, startService, tempDir, type Service } from "./support";

test.use({ trace: "off", screenshot: "off" }); // a failure trace would record the revealed key
const GOOD = "nexus-fake-e2e-keys-good-4f2a";
const BUSY = "nexus-fake-e2e-keys-busy-9c1d";
let double: ProviderDouble;
let base: string;
let svc: Service | null = null;
test.beforeAll(async () => { double = await startProviderDouble(); });
test.afterAll(async () => { await double.close(); });
test.beforeEach(async () => { base = await tempDir("nexus-keys-"); });
test.afterEach(async () => { await svc?.stop(); svc = null; await rm(base, { recursive: true, force: true }); });

async function filesContaining(dir: string, needle: string): Promise<string[]> {
  const hits: string[] = [];
  for (const name of await readdir(dir).catch(() => [] as string[])) {
    const p = join(dir, name);
    const s = await stat(p).catch(() => null);
    if (!s) continue;
    if (s.isDirectory()) hits.push(...await filesContaining(p, needle));
    else if ((await readFile(p).catch(() => Buffer.alloc(0))).includes(needle)) hits.push(p);
  }
  return hits;
}

const sections = (page: Page) => page.getByRole("navigation", { name: "Sections" });

async function seed() {
  svc = await startService(join(base, "profile"), join(base, "ws"), ["--init-sample"], { NEXUS_VAULT_PROTECTION: "file" });
  const api = await apiSession(svc);
  const good = (await api("POST", "/keys", { custom: { name: "Local double", baseUrl: double.baseUrl, model: "nexus-test-double" }, key: GOOD, label: "DOUBLE_KEY" })).body;
  // Imported, not added: an import does not check the key, so it is not cooling down yet.
  await api("POST", "/keys/import", { text: JSON.stringify([{ provider: "Busy double", baseUrl: double.baseUrl, label: "BUSY_KEY", key: BUSY }]) });
  const busyId = (await api("GET", "/keys")).body.providers.find((p: { name: string }) => p.name === "Busy double").id;
  await api("POST", `/key-providers/${busyId}/models`, { modelId: "nexus-test-double-429" });
  await api("POST", `/key-providers/${good.providerId}/models/test`, { modelId: "nexus-test-double" });
  // Busy first in the chain, so Auto must fall back to the local double.
  const keys = (await api("GET", "/keys")).body;
  const busy = keys.providers.find((p: { name: string }) => p.name === "Busy double");
  const local = keys.providers.find((p: { name: string }) => p.name === "Local double");
  await api("PUT", "/routing", { mode: "auto", pinned: null, chain: [{ providerId: busy.id, modelId: "nexus-test-double-429" }, { providerId: local.id, modelId: "nexus-test-double" }] });
  return api;
}

test("Keys page: import, reveal, copy, rename, flag, scope, switch off and delete; the key stays out of storage", async ({ page, context }) => {
  await seed();
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto(await launchUrl(svc!));
  await sections(page).getByRole("link", { name: "Keys", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Keys" })).toBeVisible();
  const local = page.getByRole("listitem", { name: "Provider Local double" });
  await expect(local).toContainText("1 healthy");

  // Import a .env: a catalogue provider and an unknown one that waits for its address.
  await page.getByRole("button", { name: "Import .env" }).click();
  await page.getByRole("textbox", { name: "Keys" }).fill("GROQ_KEY=nexus-fake-e2e-groq-000011\nMYSTERY_KEY=nexus-fake-e2e-myst-000022\nPORT=3000");
  await page.getByRole("button", { name: "Import", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "added" })).toContainText("1 need an address");
  await page.getByRole("button", { name: "Done" }).click();
  const groq = page.getByRole("listitem", { name: "Provider Groq" });
  await groq.getByRole("switch", { name: /Groq on/ }).click(); // never call the real provider
  await expect(page.getByRole("listitem", { name: "Provider Mystery" })).toContainText("needs its address");

  // Reveal, copy, rename, flag and scope one key.
  await local.getByRole("button", { name: "Expand Local double" }).click();
  const row = local.getByRole("listitem", { name: "Key DOUBLE_KEY" });
  await expect(row).toContainText("nexu…4f2a");
  await row.getByRole("button", { name: "Show DOUBLE_KEY" }).click();
  await expect(row).toContainText(GOOD);
  await row.getByRole("button", { name: "Hide DOUBLE_KEY" }).click();
  await expect(row).not.toContainText(GOOD);
  await row.getByRole("button", { name: "Copy DOUBLE_KEY" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Copied DOUBLE_KEY." })).toBeVisible();
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe(GOOD);
  await row.getByRole("button", { name: "Edit DOUBLE_KEY" }).click();
  await row.getByRole("textbox", { name: "Key name" }).fill("LOCAL_KEY");
  await row.getByRole("button", { name: "Save" }).click();
  const renamed = local.getByRole("listitem", { name: "Key LOCAL_KEY" });
  await renamed.getByRole("button", { name: "Flag LOCAL_KEY as not working" }).click();
  await expect(renamed).toContainText("flagged");
  await renamed.getByRole("button", { name: "Check LOCAL_KEY" }).click();
  await expect(page.getByRole("status").filter({ hasText: "LOCAL_KEY: healthy" })).toBeVisible();

  // Filters: a flagged key is an issue; switching it off moves it to Disabled.
  await page.getByRole("button", { name: "Issues", exact: true }).click();
  await expect(page.getByRole("listitem", { name: "Provider Local double" })).toBeVisible();
  await expect(page.getByRole("listitem", { name: "Provider Busy double" })).toHaveCount(0);
  await page.getByRole("button", { name: "All", exact: true }).click();
  await renamed.getByRole("switch", { name: "LOCAL_KEY on" }).click();
  await page.getByRole("button", { name: "Disabled", exact: true }).click();
  await expect(page.getByRole("listitem", { name: "Provider Local double" })).toBeVisible();
  await expect(page.getByRole("listitem", { name: "Provider Busy double" })).toHaveCount(0);
  await page.getByRole("button", { name: "All", exact: true }).click();

  // The chain can be reordered from the keyboard.
  await page.getByRole("tab", { name: "Models & routing" }).click();
  const chain = page.getByRole("list", { name: "Fallback chain" });
  const order = async () => (await chain.getByRole("listitem").allTextContents()).map((t) => (t.includes("Busy double") ? "busy" : t.includes("Local double") ? "local" : "other")).filter((x) => x !== "other");
  await expect.poll(order).toEqual(["busy", "local"]);
  await chain.getByRole("listitem").filter({ hasText: "Busy double" }).focus();
  await page.keyboard.press("Alt+ArrowDown");
  await expect.poll(order).toEqual(["local", "busy"]);

  const storage = await page.evaluate(() => JSON.stringify({ s: { ...sessionStorage }, l: { ...localStorage } }));
  expect(storage).not.toContain(GOOD);
  expect(await filesContaining(join(base, "profile"), GOOD)).toEqual([]);
  expect(await filesContaining(join(base, "ws"), GOOD)).toEqual([]);
});

test("Chat: Auto falls back past a rate-limited key, names the route, and the sidebar switches change routing", async ({ page }) => {
  await seed();
  await page.goto(await launchUrl(svc!));
  await sections(page).getByRole("link", { name: "Chat", exact: true }).click();
  const settings = page.getByRole("complementary", { name: "Chat settings" });
  await expect(settings).toContainText("2 of 2 on");

  // Ask, from the chat page: only the tested local double can use tools, so it answers.
  await page.getByRole("textbox").first().fill("Which action from the kickoff still has no issue?");
  await page.getByRole("button", { name: "Send", exact: true }).click();
  const answer = page.getByRole("article", { name: "Answer" }).last();
  await expect(answer).toContainText("has no matching issue");
  await expect(answer.getByLabel("Answered by")).toContainText("Local double");
  await expect(page.getByRole("complementary", { name: "Conversations" })).toContainText("Which action from the kickoff");

  // General chat: Busy double is first in the chain and rate limited, so Auto falls back.
  await page.getByRole("group", { name: "Mode" }).getByRole("button", { name: "Chat", exact: true }).click();
  await page.getByRole("textbox").first().fill("Say hello");
  await page.keyboard.press("Enter");
  const reply = page.getByRole("article", { name: "Answer" }).last();
  await expect(reply).toContainText("Fixture reply.");
  await expect(reply.getByLabel("Answered by")).toContainText("Local double");
  await expect(reply.getByLabel("Answered by")).toContainText("fell back 1 time");

  // Switching the local double off in the sidebar leaves only the busy route: the reply fails honestly.
  await settings.getByRole("switch", { name: "Local double on" }).click();
  await expect(settings).toContainText("1 of 2 on");
  await page.getByRole("textbox").first().fill("Say hello again");
  await page.keyboard.press("Enter");
  await expect(page.getByText(/rate limiting|could not be answered/i).last()).toBeVisible();

  // Rename and delete the conversation.
  const list = page.getByRole("complementary", { name: "Conversations" });
  await list.getByRole("listitem").first().hover();
  await list.getByRole("button", { name: /^Rename / }).first().click();
  await list.getByRole("textbox", { name: "Conversation title" }).fill("Kickoff check");
  await list.getByRole("button", { name: "Save" }).click();
  await expect(list).toContainText("Kickoff check");
  await list.getByRole("listitem").first().hover();
  await list.getByRole("button", { name: "Delete Kickoff check" }).click();
  // A delete asks in a popup, Cancel focused (DEC-138).
  const asking = page.getByRole("dialog", { name: "Delete this chat?" });
  await expect(asking.getByRole("button", { name: "Cancel" })).toBeFocused();
  await asking.getByRole("button", { name: "Delete chat" }).click();
  await expect(asking).toHaveCount(0);
  await expect(list).toContainText("No conversations yet.");
});

test("Chat: drafts a note that only the user's click creates, and reads the workspace only after Allow (DEC-055)", async ({ page }) => {
  await seed();
  await page.goto(await launchUrl(svc!));
  await sections(page).getByRole("link", { name: "Chat", exact: true }).click();
  await page.getByRole("group", { name: "Mode" }).getByRole("button", { name: "Chat", exact: true }).click();
  await page.getByRole("textbox").first().fill("Please create a note about the hackathon");
  await page.keyboard.press("Enter");
  const draft = page.getByRole("region", { name: "Drafted note Fixture note.md" });
  await expect(draft).toContainText("Drafted by the test double.");
  await expect(stat(join(base, "ws", "Fixture note.md"))).rejects.toThrow();
  await draft.getByRole("button", { name: "Add note" }).click();
  await expect(draft).toContainText("Added");
  expect(await readFile(join(base, "ws", "Fixture note.md"), "utf8")).toBe("# Fixture note\n\nDrafted by the test double.");

  // A question about the workspace asks first; Allow reads it and asks again.
  await page.goto(`http://127.0.0.1:${svc!.port}/chat`);
  await page.getByRole("textbox").first().fill("What do my notes say about the kickoff?");
  await page.keyboard.press("Enter");
  const card = page.getByRole("region", { name: "Permission to read your workspace" });
  await expect(card).toContainText("To read your notes about this.");
  await card.getByRole("button", { name: "Allow and ask again" }).click();
  await expect(page.getByRole("article", { name: "Answer" }).last()).toContainText("Fixture reply from your notes:");
  await expect(page.getByRole("status").filter({ hasText: "Chat can read this workspace" })).toBeVisible();

  // Once allowed, the schedule and the projects too: Monday to Sunday of the workspace's week.
  await page.getByRole("textbox").first().fill("What does my schedule look like this week?");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("article", { name: "Answer" }).last()).toContainText(/Fixture schedule from \d{4}-\d{2}-\d{2} to \d{4}-\d{2}-\d{2}:/);
  await page.getByRole("textbox").first().fill("What are my projects?");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("article", { name: "Answer" }).last()).toContainText("Fixture projects: NEX.");
});
