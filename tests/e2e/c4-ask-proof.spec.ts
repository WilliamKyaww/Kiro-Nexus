// Slice C4: proof of grounded read-only Ask, end to end, with the deterministic provider
// double (a labelled fixture, not AI), in two different fictional workspaces.
import { createHash } from "node:crypto";
import { mkdir, readFile, readdir, rm, stat, writeFile } from "node:fs/promises";
import { join, relative } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { startProviderDouble, type ProviderDouble } from "../../tools/provider-double/server.mjs";
import { evaluateTurn } from "../../scripts/live-ask-check.mjs";
import { apiSession, launchUrl, startService, tempDir, type Service, createIssueOnBoard } from "./support";

/** The live check's acceptance for one turn, applied to the stored conversation (shared logic). */
async function journeyChecks(ws: string, turn: 1 | 2): Promise<string[]> {
  const dir = join(ws, ".nexus", "conversations");
  const [file] = await readdir(dir);
  const conversation = JSON.parse(await readFile(join(dir, file!), "utf8"));
  const answers = conversation.messages.filter((m: { role: string }) => m.role === "assistant");
  const records = JSON.parse(await readFile(join(ws, ".nexus", "issues.json"), "utf8")).issues as Array<{ key: string; title: string; status: string; due: unknown }>;
  const issues = records.map((i) => i.key);
  // The stored records let the check compare what the answer states with them (R5-3).
  return evaluateTurn(answers[turn - 1], turn, { actionsHeadingExists: true, existingIssues: new Set(issues), records }).filter((c) => !c.ok).map((c) => `${c.name}: ${c.detail}`);
}

test.use({ trace: "off", screenshot: "off" }); // a fake key is typed in Settings
const KEY = "nexus-fake-e2e-key-5d1c8a";
const QUESTION = "Which action from the kickoff still has no issue?";
let double: ProviderDouble;
let base: string;
let svc: Service | null = null;
test.beforeAll(async () => { double = await startProviderDouble(); });
test.afterAll(async () => { await double.close(); });
test.beforeEach(async () => { base = await tempDir("nexus-c-ask-"); });
test.afterEach(async () => { await svc?.stop(); svc = null; await rm(base, { recursive: true, force: true }); });

async function workspaceHashes(dir: string): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  const walk = async (d: string) => {
    for (const name of await readdir(d)) {
      const p = join(d, name);
      const rel = relative(dir, p).replace(/\\/g, "/");
      // state/ is the service's own reminder state (B4), written by the scheduler, not by Ask.
      if (rel.startsWith(".nexus/conversations") || rel.startsWith(".nexus/state") || rel === ".nexus/lock") continue;
      if ((await stat(p)).isDirectory()) await walk(p);
      else out[rel] = createHash("sha256").update(await readFile(p)).digest("hex");
    }
  };
  await walk(dir);
  return out;
}

const nav = (page: Page, name: string) => page.getByRole("navigation", { name: "Sections" }).getByRole("link", { name, exact: true }).click();

async function addProvider(page: Page, name: string, model: string, expected: RegExp = /Tool calling: Yes/) {
  await nav(page, "Settings");
  // Settings shows one category at a time (2 December).
  await page.getByRole("navigation", { name: "Settings categories" }).getByRole("link", { name: "AI", exact: true }).click();
  // Add provider asks in a popup (DEC-139).
  await page.getByRole("button", { name: "Add provider" }).click();
  const form = page.getByRole("dialog", { name: "Add provider" });
  await form.getByLabel("Name").fill(name);
  await form.getByLabel("Base URL").fill(double.baseUrl);
  await form.getByLabel("Model").fill(model);
  await form.getByLabel("API key").fill(KEY);
  await form.getByRole("button", { name: "Add provider" }).click();
  await expect(page.getByRole("listitem", { name: `Provider ${name}` })).toContainText(expected);
}

async function askFromHome(page: Page, question: string) {
  await nav(page, "Home");
  await page.getByRole("textbox", { name: "Ask about your notes and projects" }).fill(question);
  await page.getByRole("button", { name: "Send", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: question })).toBeVisible();
}

const lastAnswer = (page: Page) => page.getByRole("article", { name: "Answer" }).last();

test("panel handles a failed send once and clears the thread and composer on workspace switch", async ({ page }) => {
  svc = await startService(join(base, "profile"), join(base, "first"), ["--init-sample"]);
  await page.goto(await launchUrl(svc)); await addProvider(page, "Panel fixture", "nexus-test-double"); await nav(page, "Notes");
  const toggle = page.getByRole("button", { name: "Chat panel" });
  await toggle.click();
  const panel = page.getByRole("dialog", { name: "Chat panel" });
  const input = panel.getByRole("textbox");
  await input.fill(QUESTION); await panel.getByRole("button", { name: "Send" }).click();
  await expect(panel.getByRole("article", { name: "Answer" })).toBeVisible();
  let posts = 0;
  await page.route("**/api/v1/conversations/*/ask", async route => { posts++; await route.fulfill({
    status: 503, contentType: "application/json", body: JSON.stringify({ error: { code: "UNAVAILABLE", message: "Fictional provider unavailable." } }),
  }); });
  await input.fill("Keep my follow-up");
  await panel.getByRole("form").evaluate(element => {
    const form = element as HTMLFormElement;
    form.requestSubmit(); form.requestSubmit();
  });
  await expect(panel.getByRole("alert")).toContainText("Fictional provider unavailable");
  expect(posts).toBe(1); await expect(input).toHaveValue("Keep my follow-up");
  const second = join(base, "second"); await mkdir(second);
  const api = await apiSession(svc);
  expect((await api("POST", "/workspace/open", { path: second })).status).toBe(200);
  await expect(panel).toBeHidden();
  await toggle.click(); await expect(input).toHaveValue("");
  await expect(panel.getByRole("combobox")).toHaveValue("");
  await expect(panel.getByRole("article", { name: "Answer" })).toHaveCount(0);
});

test("chat panel preserves a draft, opens citations and expands the same conversation", async ({ page }) => {
  const ws = join(base, "ws");
  svc = await startService(join(base, "profile"), ws, ["--init-sample"]);
  await page.goto(await launchUrl(svc));
  await nav(page, "Notes");
  const button = page.getByRole("button", { name: "Chat panel" });
  const panel = page.getByRole("dialog", { name: "Chat panel" });
  await button.click(); await expect(panel.getByRole("button", { name: "Send" })).toBeDisabled();
  await panel.getByRole("button", { name: "Close chat" }).click();
  await addProvider(page, "Panel fixture", "nexus-test-double");
  await nav(page, "Notes");
  const note = page.getByRole("list", { name: "Note files", exact: true }).getByRole("link", { name: /kickoff/ });
  await note.click();
  await page.getByRole("button", { name: "Edit", exact: true }).click();
  const editor = page.getByRole("textbox", { name: /Markdown for/ });
  const draft = (await editor.inputValue()) + "\nPanel draft";
  await editor.fill(draft);
  await button.click();
  const composer = panel.getByRole("textbox", { name: "Ask about your notes and projects" });
  await composer.fill(QUESTION); await panel.getByRole("button", { name: "Send" }).click();
  await expect(panel.getByRole("article", { name: "Answer" })).toBeVisible();
  await expect(editor).toHaveValue(draft);
  const id = await panel.getByRole("combobox", { name: "Conversation" }).inputValue();
  await panel.getByRole("link", { name: /Kickoff.*Actions/ }).first().click();
  await expect(panel).toBeVisible(); await expect(page).toHaveURL(/heading=actions/);
  await composer.fill("Follow up about the plan");
  await panel.getByRole("button", { name: "Close chat" }).click();
  await button.click(); await expect(composer).toHaveValue("Follow up about the plan");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.keyboard.press("Escape"); await expect(panel).toBeHidden(); await expect(button).toBeFocused();
  await button.click();
  await panel.getByRole("button", { name: "Expand chat" }).click();
  await expect(page).toHaveURL(new RegExp("/c/" + id + "$"));
  await expect(page.getByRole("textbox", { name: "Ask about your notes and projects" })).toHaveValue("Follow up about the plan");
  expect(await readFile(join(ws, "meetings/2026-11-24 kickoff.md"), "utf8")).not.toContain("Panel draft");
});

test("the kickoff question is answered from both sources, citations open and return, and Ask changes nothing", async ({ page }) => {
  const ws = join(base, "ws");
  svc = await startService(join(base, "profile"), ws, ["--init-sample"]);
  await page.goto(await launchUrl(svc));

  // AI off: the composer is disabled, explains why, and Home still offers notes.
  await expect(page.getByText("AI is off", { exact: true })).toBeVisible();
  await expect(page.getByRole("textbox", { name: "Ask about your notes and projects" })).toBeDisabled();
  await expect(page.getByRole("link", { name: "Open the kickoff meeting note" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Edit" })).toBeDisabled();

  await addProvider(page, "Local test double", "nexus-test-double");
  await nav(page, "Home");
  await expect(page.getByTestId("model-chip")).toHaveText(`Model: nexus-test-double via 127.0.0.1:${double.port} (test double)`);
  await expect(page.getByText(`Ask sends excerpts of the notes and issues it reads to 127.0.0.1:${double.port}.`)).toBeVisible();

  const before = await workspaceHashes(ws);
  await askFromHome(page, QUESTION);
  const answer = lastAnswer(page);
  await expect(answer).toContainText("Answer from the local test double: a fixed, rule-based fixture, not AI.");
  const facts = answer.getByRole("region", { name: "Recorded facts" });
  await expect(facts).toContainText("“Will writes the judge instructions” has no matching issue.");
  await expect(facts).toContainText("“Hein builds the calendar view” is tracked by NEX-1");
  await expect(answer.getByRole("region", { name: "Suggestions (not established facts)" })).toContainText("Create an issue for “Will writes the judge instructions”.");
  await expect(answer).toContainText("Consulted:");
  expect(await workspaceHashes(ws)).toEqual(before);
  expect(await journeyChecks(ws, 1)).toEqual([]); // the same acceptance as npm run live:check

  // Citations open the exact heading and the issue, and lead back.
  await facts.getByRole("link", { name: "Kickoff, 24 November 2026 › Actions" }).first().click();
  await expect(page.locator(".heading-target")).toContainText("Actions");
  await page.getByRole("link", { name: "← Back to conversation" }).click();
  await expect(page.getByRole("heading", { level: 1, name: QUESTION })).toBeVisible();
  await facts.getByRole("link", { name: "NEX-1 Build calendar view" }).click();
  await expect(page.getByRole("heading", { name: "NEX-1 Build calendar view" })).toBeVisible();
  await page.getByRole("link", { name: "← Back to conversation" }).click();
  const conversationUrl = page.url();

  // Create the missing issue by hand, then ask again in the same conversation.
  await nav(page, "Projects");
  await page.getByRole("link", { name: /NEX Nexus hackathon/ }).click();
  await createIssueOnBoard(page, "Write the judge instructions");
  await expect(page.getByRole("link", { name: "NEX-2 Write the judge instructions" })).toBeVisible();
  const afterManual = await workspaceHashes(ws);
  await page.goto(conversationUrl);
  await page.getByRole("textbox", { name: "Ask about your notes and projects" }).fill(QUESTION);
  await page.getByRole("button", { name: "Send", exact: true }).click();
  await expect(page.getByRole("article", { name: "Answer" })).toHaveCount(2);
  const second = lastAnswer(page).getByRole("region", { name: "Recorded facts" });
  await expect(second).toContainText("“Will writes the judge instructions” is tracked by NEX-2");
  await expect(second).not.toContainText("has no matching issue");
  expect(await workspaceHashes(ws)).toEqual(afterManual);
  expect(await journeyChecks(ws, 2)).toEqual([]);

  // The conversation is saved in the workspace and survives a restart.
  const files = await readdir(join(ws, ".nexus", "conversations"));
  expect(files).toHaveLength(1);
  await svc.stop();
  svc = await startService(join(base, "profile"));
  await page.goto(await launchUrl(svc));
  await expect(page.getByRole("link", { name: QUESTION })).toBeVisible();
  await page.getByRole("link", { name: QUESTION }).click();
  await expect(page.getByRole("article", { name: "Answer" })).toHaveCount(2);
});

test("a follow-up uses the same conversation and the current workspace", async ({ page }) => {
  const ws = join(base, "ws");
  svc = await startService(join(base, "profile"), ws, ["--init-sample"]);
  const api = await apiSession(svc);
  await page.goto(await launchUrl(svc));
  await addProvider(page, "Local test double", "nexus-test-double");
  await askFromHome(page, QUESTION);
  await expect(lastAnswer(page).getByRole("region", { name: "Recorded facts" })).toContainText("has no matching issue");
  const ask = async (question: string, answers: number) => {
    await page.getByRole("textbox", { name: "Ask about your notes and projects" }).fill(question);
    await page.getByRole("button", { name: "Send", exact: true }).click();
    await expect(page.getByRole("article", { name: "Answer" })).toHaveCount(answers);
    return lastAnswer(page).getByRole("region", { name: "Recorded facts" });
  };
  const followUp = await ask("Which of those is already tracked?", 2);
  await expect(followUp).toContainText("“Hein builds the calendar view” is tracked by NEX-1");
  await expect(followUp).not.toContainText("judge");
  await followUp.getByRole("link", { name: "NEX-1 Build calendar view" }).click();
  await expect(page.getByRole("heading", { name: "NEX-1 Build calendar view" })).toBeVisible();
  await page.getByRole("link", { name: "← Back to conversation" }).click();

  const project = (await api("GET", "/projects")).body.projects[0];
  await api("POST", "/issues", { projectId: project.id, title: "Write the judge instructions" });
  const after = await ask("Which of those is already tracked?", 3);
  await expect(after).toContainText("“Will writes the judge instructions” is tracked by NEX-2");
  await expect(after).toContainText("“Hein builds the calendar view” is tracked by NEX-1");
});

test("an absence claim made without reading every issue is shown as not confirmed", async ({ page }) => {
  const ws = join(base, "ws");
  // The test-only cap stops Nexus reading the other records itself, so coverage stays incomplete.
  svc = await startService(join(base, "profile"), ws, ["--init-sample"], { NEXUS_ASK_ISSUE_CAP: "50" });
  const api = await apiSession(svc);
  const project = (await api("GET", "/projects")).body.projects[0];
  for (let i = 2; i <= 50; i++) await api("POST", "/issues", { projectId: project.id, title: `Fictional filler task ${String(i).padStart(2, "0")}` });
  await api("POST", "/issues", { projectId: project.id, title: "Write the judge instructions" }); // NEX-51
  await page.goto(await launchUrl(svc));
  await addProvider(page, "Local test double (reads one page)", "nexus-test-double-lazy");
  await askFromHome(page, QUESTION);
  const answer = lastAnswer(page);
  await expect(answer.getByRole("region", { name: "Recorded facts" })).not.toContainText("has no matching issue");
  const unconfirmed = answer.getByRole("region", { name: "Not confirmed by the evidence" });
  await expect(unconfirmed).toContainText("“Will writes the judge instructions” has no matching issue.");
  await expect(unconfirmed).toContainText("Not confirmed: Nexus read 50 of 51 issues in this run, so a matching issue may exist.");
  await expect(answer).toContainText("Scope limited: only 50 of 51 issues were read.");
});

test("a second fictional workspace gets answers from its own names and keys", async ({ page }) => {
  const ws = join(base, "planning");
  await mkdir(join(ws, "standups"), { recursive: true });
  await writeFile(join(ws, "standups", "2026-11-20 planning.md"),
    "# Planning, 20 November 2026\n\nFictional sample data.\n\n## Action items\n\n- [ ] Priya drafts the onboarding guide\n- [ ] Tomasz migrates the billing tests\n");
  svc = await startService(join(base, "profile"), ws);
  const api = await apiSession(svc);
  const project = (await api("POST", "/projects", { key: "OPS", name: "Operations" })).body;
  await api("POST", "/issues", { projectId: project.id, title: "Migrate the billing tests" });
  await page.goto(await launchUrl(svc));
  await addProvider(page, "Local test double", "nexus-test-double");
  const before = await workspaceHashes(ws);
  await askFromHome(page, "Which action from the planning meeting still has no issue?");
  const facts = lastAnswer(page).getByRole("region", { name: "Recorded facts" });
  await expect(facts).toContainText("“Priya drafts the onboarding guide” has no matching issue.");
  await expect(facts).toContainText("“Tomasz migrates the billing tests” is tracked by OPS-1");
  await expect(lastAnswer(page)).not.toContainText(/NEX-|judge|calendar/);
  await facts.getByRole("link", { name: "Planning, 20 November 2026 › Action items" }).first().click();
  await expect(page.locator(".heading-target")).toContainText("Action items");
  expect(await workspaceHashes(ws)).toEqual(before);
});
