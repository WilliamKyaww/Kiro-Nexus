// nexus-refresh: autosave (DEC-048), the personal timetable (DEC-049) and the redesigned shell
// (DEC-047), in Edge with a disposable copy of the fictional sample. AI is off throughout.
import { readFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { apiSession, launchUrl, startService, tempDir, type Service } from "./support";

let base: string;
let svc: Service | null = null;
test.beforeEach(async () => { base = await tempDir("nexus-refresh-"); });
test.afterEach(async () => { await svc?.stop(); svc = null; await rm(base, { recursive: true, force: true }); });
const sections = (page: Page) => page.getByRole("navigation", { name: "Sections" });

test("autosave: a note saves after typing stops, history keeps it, and the switch in Settings turns it off", async ({ page }) => {
  svc = await startService(join(base, "profile"), join(base, "ws"), ["--init-sample"], { NEXUS_AUTOSAVE_DEFAULT: "on" });
  const api = await apiSession(svc);
  await api("POST", "/notes", { path: "Auto.md", content: "# Auto\n\nFirst line" });
  await page.goto(await launchUrl(svc));
  await page.goto(`http://127.0.0.1:${svc.port}/notes?path=Auto.md&edit=1`);
  const editor = page.getByRole("textbox", { name: "Markdown for Auto.md" });
  await editor.click();
  await page.keyboard.press("Control+End");
  await page.keyboard.type("\nSecond line");
  // There is no Save button to press: the file catches up on its own.
  await expect(page.getByRole("button", { name: "Save", exact: true })).toHaveCount(0);
  await expect.poll(() => readFile(join(base, "ws", "Auto.md"), "utf8"), { timeout: 8000 }).toContain("Second line");
  await expect(page.getByRole("status").filter({ hasText: /^Saved$/ })).toBeVisible();

  // An issue's status saves as soon as it changes.
  await page.goto(`http://127.0.0.1:${svc.port}/issues/NEX-1`);
  await page.locator('select[data-field="status"]').selectOption("done");
  await expect.poll(async () => (await api("GET", "/issues/NEX-1")).body.status, { timeout: 8000 }).toBe("done");

  // Settings → Editing → Save automatically off: typing stays a draft.
  await sections(page).getByRole("link", { name: "Settings", exact: true }).click();
  await page.getByRole("navigation", { name: "Settings categories" }).getByRole("link", { name: "Editing" }).click();
  const toggle = page.getByRole("switch", { name: "Save automatically" });
  await expect(toggle).toHaveAttribute("aria-checked", "true");
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-checked", "false");
  await page.goto(`http://127.0.0.1:${svc.port}/notes?path=Auto.md&edit=1`);
  await editor.click();
  await page.keyboard.press("Control+End");
  await page.keyboard.type("\nThird line");
  await page.waitForTimeout(2500);
  expect(await readFile(join(base, "ws", "Auto.md"), "utf8")).not.toContain("Third line");
  await expect(page.getByRole("status").filter({ hasText: "Unsaved changes" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Save", exact: true })).toBeEnabled();
});

test("timetable: the sample week, a class added from a slot, filters, the person switcher and Full schedule", async ({ page }) => {
  svc = await startService(join(base, "profile"), join(base, "ws"), ["--init-sample"]);
  const api = await apiSession(svc);
  await page.goto(await launchUrl(svc));
  await sections(page).getByRole("link", { name: "Timetable", exact: true }).click();
  const grid = page.getByRole("grid", { name: "Week timetable" });
  await expect(grid.getByRole("button", { name: /^Algorithms lecture, Monday 09:15 to 10:45/ })).toBeVisible();

  // The mark follows the half hour under the pointer, as the form fills it in (Will, 4 December).
  const slot = grid.getByRole("button", { name: "Add at 14:00 on Wednesday" });
  const box = (await slot.boundingBox())!;
  await slot.hover({ position: { x: 10, y: box.height - 6 } });
  await expect(grid.locator(".tt-aim")).toHaveText("14:30 – 15:30");
  await slot.hover({ position: { x: 10, y: 5 } });
  await expect(grid.locator(".tt-aim")).toHaveText("14:00 – 15:00");

  // Add a class from the Wednesday 14:00 slot.
  await slot.click({ position: { x: 10, y: 5 } });
  const form = page.getByRole("form", { name: "Add to your timetable" });
  await form.getByLabel("Title").fill("Fictional study group");
  await form.getByLabel("Type").selectOption("tutorial");
  await page.getByRole("button", { name: "Add to timetable" }).click();
  await expect(grid.getByRole("button", { name: /^Fictional study group, Wednesday 14:00 to 15:00/ })).toBeVisible();
  const stored = JSON.parse(await readFile(join(base, "ws", ".nexus", "timetable.json"), "utf8"));
  expect(stored.entries.some((e: { title: string; weekday: number; start: string }) => e.title === "Fictional study group" && e.weekday === 3 && e.start === "14:00")).toBe(true);

  // Chips: Wellbeing hides the lectures; module chips narrow to one module.
  await page.getByRole("group", { name: "Filter" }).getByRole("button", { name: "Wellbeing", exact: true }).click();
  await expect(grid.getByRole("button", { name: /^Gym, Tuesday/ })).toBeVisible();
  await expect(grid.getByRole("button", { name: /^Algorithms lecture/ })).toHaveCount(0);
  await page.getByRole("group", { name: "Filter" }).getByRole("button", { name: "All", exact: true }).click();

  // Hein's week, then edit and delete one of mine through its details.
  await page.getByLabel("Whose timetable").selectOption("Hein");
  await expect(grid.getByRole("button", { name: /^Café shift, Wednesday 17:00/ })).toBeVisible();
  await page.getByLabel("Whose timetable").selectOption("me");
  // A block's popup (DEC-124): its chips and times, notes added in place, Duplicate and Delete.
  await grid.getByRole("button", { name: /^Fictional study group/ }).click();
  const details = page.getByRole("dialog", { name: "Fictional study group", exact: true });
  for (const text of ["Tutorial", "Classes", "Weekly", "14:00 – 15:00", "1 hour", "Every Wednesday", "No notes for this class yet."]) await expect(details).toContainText(text);
  await details.getByRole("button", { name: "Add notes" }).click();
  await details.getByRole("textbox", { name: "Notes" }).fill("Fictional problem sheet 4.");
  await details.getByRole("button", { name: "Save notes" }).click();
  await expect(details.getByText("Fictional problem sheet 4.")).toBeVisible();
  const noted = JSON.parse(await readFile(join(base, "ws", ".nexus", "timetable.json"), "utf8"));
  expect(noted.entries.find((e: { title: string }) => e.title === "Fictional study group").notes).toBe("Fictional problem sheet 4.");
  await details.getByRole("button", { name: "Duplicate" }).click();
  await expect(form.getByLabel("Title")).toHaveValue("Fictional study group");
  await expect(form.getByLabel("Notes")).toHaveValue("Fictional problem sheet 4.");
  await form.getByLabel("Title").fill("Fictional revision group");
  await page.getByRole("button", { name: "Add to timetable" }).click();
  await expect(grid.getByRole("button", { name: /^Fictional revision group, Wednesday 14:00 to 15:00/ })).toBeVisible();
  await grid.getByRole("button", { name: /^Fictional study group/ }).click();
  // Delete asks in its own popup (DEC-138), which says Undo follows.
  await details.getByRole("button", { name: "Delete", exact: true }).click();
  const confirm = page.getByRole("dialog", { name: "Delete Fictional study group?" });
  await expect(confirm.getByText("You can undo it straight after.")).toBeVisible();
  await confirm.getByRole("button", { name: "Delete class" }).click();
  await expect(grid.getByRole("button", { name: /^Fictional study group/ })).toHaveCount(0);
  await expect(grid.getByRole("button", { name: /^Fictional revision group/ })).toHaveCount(1);

  // Full schedule adds calendar events beside the timetable.
  await api("POST", "/events", { title: "Fictional venue visit", start: { dateTime: new Date().toISOString().slice(0, 10) + "T08:00:00.000Z", timeZone: "Europe/London" }, end: null });
  await page.getByRole("group", { name: "Show" }).getByRole("button", { name: "Full schedule" }).click();
  await expect(page).toHaveURL(/show=full/);
  await expect(grid.getByText("Fictional venue visit")).toBeVisible();
});

test("shell: the side bar holds search, New and the theme, collapses to a rail with Ctrl+\\, and Settings stays at the bottom", async ({ page }) => {
  svc = await startService(join(base, "profile"), join(base, "ws"), ["--init-sample"]);
  await page.setViewportSize({ width: 1360, height: 900 });
  await page.goto(await launchUrl(svc));
  await expect(page.getByRole("heading", { name: "What do you need?" })).toBeVisible();
  await expect(page.getByRole("banner")).toHaveCount(0);
  const side = (await page.locator("#sidebar").boundingBox())!;
  expect([side.x, side.y, Math.round(side.height)]).toEqual([0, 0, 900]);
  await expect(page.getByRole("button", { name: "Search", exact: true })).toHaveAttribute("aria-keyshortcuts", "Control+K");
  await expect(page.getByRole("switch", { name: "Dark mode" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Add", exact: true })).toBeVisible();
  const settings = (await sections(page).getByRole("link", { name: "Settings", exact: true }).boundingBox())!;
  const recent = (await page.getByRole("navigation", { name: "Recent notes" }).boundingBox())!;
  expect(settings.y).toBeGreaterThan(recent.y + recent.height - 1);
  await page.keyboard.press("Control+\\");
  await expect.poll(async () => Math.round((await page.locator("#sidebar").boundingBox())!.width)).toBe(60);
  await expect(sections(page).getByRole("link", { name: "Notes", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Expand the side bar" }).click();
  await expect.poll(async () => Math.round((await page.locator("#sidebar").boundingBox())!.width)).toBe(248);
});

test("extras: ? lists the shortcuts, today's note opens from Ctrl+K, a card opens in a peek, a selection goes to the chat and folders colour the graph", async ({ page }) => {
  svc = await startService(join(base, "profile"), join(base, "ws"), ["--init-sample"]);
  const api = await apiSession(svc);
  await api("POST", "/notes", { path: "Passage.md", content: "# Passage\n\nFictional line about the sample week" });
  await page.setViewportSize({ width: 1360, height: 900 });
  await page.goto(await launchUrl(svc));

  // "?" outside a text field opens the sheet; Escape closes it.
  await page.goto(`http://127.0.0.1:${svc.port}/projects/NEX`);
  await expect(page.getByRole("heading", { name: "Nexus hackathon" })).toBeVisible();
  await page.locator("body").press("?");
  const sheet = page.getByRole("dialog", { name: "Keyboard shortcuts" });
  await expect(sheet).toBeVisible();
  await expect(sheet.getByRole("region", { name: "Anywhere" })).toContainText("Chat beside the page");
  await page.keyboard.press("Escape");
  await expect(sheet).toBeHidden();

  // A card's Edit shows the issue in a panel; "Open full page" leaves for its page.
  await page.getByRole("button", { name: "Edit NEX-1" }).click();
  const peek = page.getByRole("dialog", { name: "Issue NEX-1" });
  await expect(peek.getByRole("heading", { name: "NEX-1 Build calendar view" })).toBeVisible();
  await peek.getByRole("button", { name: "Open full page" }).click();
  await expect(page).toHaveURL(/\/issues\/NEX-1$/);
  await expect(peek).toBeHidden();

  // Ctrl+K → "Open today's note" creates journal/<today>.md in the workspace zone, once.
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
  await page.keyboard.press("Control+k");
  const palette = page.getByRole("dialog", { name: "Search notes, issues and pages" });
  await palette.getByRole("combobox").fill("today");
  await palette.getByRole("option", { name: /Open today's note/ }).click();
  await expect(page.getByRole("tab", { name: `${today}.md` })).toBeVisible();
  await expect.poll(() => readFile(join(base, "ws", "journal", `${today}.md`), "utf8").catch(() => "")).toContain("## Plan");

  // "Ask about the selection" opens the chat beside the page with the passage quoted.
  await page.goto(`http://127.0.0.1:${svc.port}/notes?path=Passage.md&edit=1`);
  const editor = page.getByRole("textbox", { name: "Markdown for Passage.md" });
  await editor.click();
  await editor.press("Control+End");
  await editor.press("Shift+Home");
  await page.getByRole("group", { name: "Format selection" }).getByRole("button", { name: "Ask about the selection" }).click();
  const chat = page.getByRole("dialog", { name: "Chat panel" });
  await expect(chat).toBeVisible();
  await expect(chat.getByRole("textbox")).toHaveValue(/> Fictional line about the sample week/);
  await page.keyboard.press("Escape");

  // The graph colours nodes by cluster (DEC-126), and notes by their top-level folder when asked.
  await page.goto(`http://127.0.0.1:${svc.port}/graph`);
  const colourBy = page.getByRole("combobox", { name: "Colour nodes" });
  await expect(colourBy).toHaveValue("cluster");
  await colourBy.selectOption("folder");
  await expect(page.locator(".graph-node.is-note.is-foldered")).toHaveCount(2);
  await expect(page.locator(".graph-node.is-note:not(.is-foldered)")).toHaveCount(1);
});

test("templates: a note in templates/ starts a new note with its placeholders filled, and templates/daily.md shapes today's note", async ({ page }) => {
  svc = await startService(join(base, "profile"), join(base, "ws"), ["--init-sample"]);
  const api = await apiSession(svc);
  await api("POST", "/notes", { path: "templates/Retro.md", content: "# {{title}}\n\nHeld on {{weekday}}, {{date}}.\n\n## Went well\n\n- \n" });
  await api("POST", "/notes", { path: "templates/daily.md", content: "## Top three\n\n1. \n\n{{unknown}}\n" });
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
  await page.goto(await launchUrl(svc));

  await page.goto(`http://127.0.0.1:${svc.port}/notes?new=note`);
  const form = page.getByRole("form", { name: "Add a note" });
  await form.getByRole("textbox", { name: "Title" }).fill("Sprint retro");
  await form.getByLabel("Template").selectOption({ label: "Retro" });
  await form.getByRole("button", { name: "Add note" }).click();
  await expect(page.getByRole("tab", { name: "Sprint retro.md" })).toBeVisible();
  const made = await readFile(join(base, "ws", "Sprint retro.md"), "utf8");
  expect(made).toMatch(/^# Sprint retro\n\nHeld on \w+day, \d{4}-\d{2}-\d{2}\.\n\n## Went well/);
  expect(made).toContain(`, ${today}.`);

  // Today's note follows templates/daily.md: a heading is added, unknown placeholders stay.
  await page.goto(`http://127.0.0.1:${svc.port}/notes?daily=1`);
  await expect(page.getByRole("tab", { name: `${today}.md` })).toBeVisible();
  await expect.poll(() => readFile(join(base, "ws", "journal", `${today}.md`), "utf8").catch(() => ""))
    .toMatch(/^# .+\n\n## Top three\n\n1\. \n\n\{\{unknown\}\}\n$/);
});

test("calendar: a timed event drags to another day and time, its end drags longer, a click still opens it, and a series stays put", async ({ page }) => {
  svc = await startService(join(base, "profile"), join(base, "ws"), ["--init-sample"]);
  const api = await apiSession(svc);
  const made = await api("POST", "/events", { title: "Fictional design review", reminder: false,
    start: { dateTime: "2026-12-09T10:00:00.000Z", timeZone: "Europe/London" }, end: { dateTime: "2026-12-09T11:00:00.000Z", timeZone: "Europe/London" } });
  const id = made.body.id as string;
  await api("POST", "/events", { title: "Fictional weekly stand-up", reminder: false, repeatCount: 3,
    start: { dateTime: "2026-12-08T09:00:00.000Z", timeZone: "Europe/London" }, end: { dateTime: "2026-12-08T09:15:00.000Z", timeZone: "Europe/London" } });
  const stored = async () => ((await api("GET", "/calendar/events")).body.events as Array<{ id: string; start: { dateTime: string }; end: { dateTime: string } }>).find((e) => e.id === id)!;
  await page.setViewportSize({ width: 1360, height: 900 });
  await page.goto(await launchUrl(svc));
  await page.goto(`http://127.0.0.1:${svc.port}/calendar?view=week&date=2026-12-09`);

  const block = page.locator(`[data-drag-event="${id}"]`);
  await expect(block).toBeVisible();
  await expect(page.locator(".timetable-block", { hasText: "Fictional weekly stand-up" }).first()).not.toHaveAttribute("data-drag-event", /.+/);
  const wed = (await page.locator('[data-timetable-date="2026-12-09"]').boundingBox())!;
  const hour = wed.height / 10; // 08:00 to 18:00 shown
  const box = (await block.boundingBox())!;

  // Wednesday 10:00–11:00 → Thursday 11:30–12:30.
  await page.mouse.move(box.x + box.width / 2, box.y + 8);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + wed.width, box.y + 8 + hour * 1.5, { steps: 8 });
  await expect(page.locator(".timetable-ghost")).toHaveText("11:30–12:30");
  const shots = process.env.NEXUS_REFINEMENT_SHOTS;
  if (shots) await page.screenshot({ path: join(shots, "calendar-drag.png") });
  await page.mouse.up();
  await expect.poll(async () => (await stored()).start.dateTime).toBe("2026-12-10T11:30:00.000Z");
  expect((await stored()).end.dateTime).toBe("2026-12-10T12:30:00.000Z");
  // A corner card says where it went, with Undo (DEC-131).
  await expect(page.getByTestId("action-toast").filter({ hasText: "Moved “Fictional design review”" })).toContainText("11:30–12:30");
  // The drop did not open the details or a new event.
  await expect(page.getByRole("dialog")).toHaveCount(0);

  // Its bottom edge: 12:30 → 13:00.
  const moved = (await block.boundingBox())!;
  await page.mouse.move(moved.x + moved.width / 2, moved.y + moved.height - 2);
  await page.mouse.down();
  await page.mouse.move(moved.x + moved.width / 2, moved.y + moved.height - 2 + hour / 2, { steps: 6 });
  await page.mouse.up();
  await expect.poll(async () => (await stored()).end.dateTime).toBe("2026-12-10T13:00:00.000Z");
  expect((await stored()).start.dateTime).toBe("2026-12-10T11:30:00.000Z");
  // Ctrl+Z outside a text field takes the resize back, and Ctrl+Shift+Z does it again.
  await page.keyboard.press("Control+z");
  await expect.poll(async () => (await stored()).end.dateTime).toBe("2026-12-10T12:30:00.000Z");
  await page.keyboard.press("Control+Shift+z");
  await expect.poll(async () => (await stored()).end.dateTime).toBe("2026-12-10T13:00:00.000Z");

  // A click without movement still opens the details.
  await block.getByRole("button", { name: /Fictional design review/ }).click();
  await expect(block.getByRole("button", { name: /Fictional design review/ })).toHaveAttribute("aria-expanded", "true");
});

test("board undo: a move offers Undo in a corner card, then Redo, and Ctrl+Z does the same outside text fields", async ({ page }) => {
  svc = await startService(join(base, "profile"), join(base, "ws"), ["--init-sample"]);
  const api = await apiSession(svc);
  const status = async () => (await api("GET", "/issues/NEX-1")).body.status as string;
  await page.goto(await launchUrl(svc));
  await page.goto(`http://127.0.0.1:${svc.port}/projects/NEX`);
  const card = page.getByTestId("card-NEX-1");
  // The corner cards (DEC-131) replaced the board's own Undo bar.
  const toast = (text: string) => page.getByTestId("action-toast").filter({ hasText: text });

  await card.focus();
  await page.keyboard.press("Alt+ArrowRight");
  await expect(page.locator(".board-announce")).toHaveText("NEX-1 moved to Done.");
  await expect.poll(status).toBe("done");
  await expect(toast("NEX-1 moved to Done.")).toBeVisible();
  if (process.env.NEXUS_REFINEMENT_SHOTS) await page.screenshot({ path: join(process.env.NEXUS_REFINEMENT_SHOTS, "board-undo.png") });
  await toast("NEX-1 moved to Done.").getByRole("button", { name: "Undo" }).click();
  await expect.poll(status).toBe("in_progress");
  await expect(page.locator(".board-announce")).toHaveText("NEX-1 moved to In progress.");
  // Undone, it offers Redo, which moves the card again.
  await toast("Undone: NEX-1 moved to Done.").getByRole("button", { name: "Redo" }).click();
  await expect.poll(status).toBe("done");
  await expect(toast("Redone: NEX-1 moved to Done.")).toBeVisible();
  await page.keyboard.press("Control+z");
  await expect.poll(status).toBe("in_progress");

  await card.focus();
  await page.keyboard.press("Alt+ArrowRight");
  await expect.poll(status).toBe("done");
  await page.keyboard.press("Control+z");
  await expect.poll(status).toBe("in_progress");
  await expect(card).toBeFocused();
  await page.keyboard.press("Control+Shift+z");
  await expect.poll(status).toBe("done");
});

test("properties: front matter shows as editable properties above the preview, saves as YAML, and odd YAML stays read-only", async ({ page }) => {
  svc = await startService(join(base, "profile"), join(base, "ws"), ["--init-sample"]);
  const api = await apiSession(svc);
  await api("POST", "/notes", { path: "Props.md", content: "---\nstatus: draft\ntags: [sample, fictional]\n---\n# Props\n\nFictional body line" });
  await api("POST", "/notes", { path: "Raw.md", content: "---\n# a comment\nstatus: draft\n---\n# Raw\n" });
  await api("POST", "/notes", { path: "Bare.md", content: "# Bare\n\nNo properties yet" });
  const file = (name: string) => readFile(join(base, "ws", name), "utf8");
  await page.setViewportSize({ width: 1360, height: 900 });
  await page.goto(await launchUrl(svc));

  await page.goto(`http://127.0.0.1:${svc.port}/notes?path=Props.md`);
  const props = page.getByRole("region", { name: "Properties" });
  await expect(props.getByRole("textbox", { name: "Property status" })).toHaveValue("draft");
  await expect(props.getByRole("textbox", { name: "Property tags" })).toHaveValue("sample, fictional");
  // The block is not drawn as a rule and a heading.
  await expect(page.getByRole("heading", { name: "Props", level: 1 })).toBeVisible();
  await expect(page.locator(".note-doc h2")).toHaveCount(0);
  await expect(page.locator(".note-doc hr")).toHaveCount(0);
  if (process.env.NEXUS_REFINEMENT_SHOTS) await page.screenshot({ path: join(process.env.NEXUS_REFINEMENT_SHOTS, "note-properties.png") });

  await props.getByRole("textbox", { name: "Property status" }).fill("done");
  await props.getByRole("textbox", { name: "Property status" }).press("Enter");
  await props.getByRole("button", { name: "Add property" }).click();
  await props.getByRole("textbox", { name: "Property name" }).fill("owner");
  await props.getByRole("textbox", { name: "Property value" }).fill("Hein: design");
  await props.getByRole("button", { name: "Add", exact: true }).click();
  await props.getByRole("button", { name: "Remove property tags" }).click();
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect.poll(() => file("Props.md")).toBe("---\nstatus: done\nowner: \"Hein: design\"\n---\n# Props\n\nFictional body line");

  // YAML that Nexus does not edit (here, a comment) is shown as written, with nothing to edit.
  await page.goto(`http://127.0.0.1:${svc.port}/notes?path=Raw.md`);
  const raw = page.getByRole("region", { name: "Properties" });
  await expect(raw).toContainText("Edit them in Markdown");
  await expect(raw).toContainText("# a comment");
  await expect(raw.getByRole("textbox")).toHaveCount(0);
  // Its YAML comment is not taken for the note's title.
  const recent = page.getByRole("navigation", { name: "Recent notes" });
  await expect(recent.getByRole("link", { name: "Raw", exact: true })).toBeVisible();
  await expect(recent).not.toContainText("a comment");

  // A note without properties gets one from its details.
  await page.goto(`http://127.0.0.1:${svc.port}/notes?path=Bare.md`);
  await expect(page.getByRole("region", { name: "Properties" })).toHaveCount(0);
  await page.getByRole("button", { name: "Note details" }).click();
  await page.getByRole("complementary", { name: "About this note" }).getByRole("button", { name: "Add a property" }).click();
  const added = page.getByRole("region", { name: "Properties" });
  await added.getByRole("textbox", { name: "Property name" }).fill("status");
  await added.getByRole("textbox", { name: "Property value" }).fill("idea");
  await added.getByRole("button", { name: "Add", exact: true }).click();
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect.poll(() => file("Bare.md")).toBe("---\nstatus: idea\n---\n\n# Bare\n\nNo properties yet");
});

test("notes: no note open offers Create and Go to (Ctrl+O); live preview shows bullets and checkboxes that edit the Markdown", async ({ page }) => {
  svc = await startService(join(base, "profile"), join(base, "ws"), ["--init-sample"], { NEXUS_LIVE_DEFAULT: "on" });
  await page.setViewportSize({ width: 1360, height: 900 });
  await page.goto(await launchUrl(svc));
  await page.goto(`http://127.0.0.1:${svc.port}/notes`);
  await expect(page.getByRole("heading", { name: "No note is open" })).toBeVisible();
  await expect(page.getByRole("form", { name: "Add a note" })).toHaveCount(0);
  await page.keyboard.press("Control+o");
  await expect(page.getByRole("dialog", { name: "Search notes, issues and pages" })).toBeVisible();
  await page.keyboard.press("Escape");

  // Live preview is on by default: dashes are bullets, task boxes are checkboxes.
  await page.goto(`http://127.0.0.1:${svc.port}/notes?path=meetings/2026-11-24%20kickoff.md&edit=1`);
  await expect(page.getByRole("checkbox", { name: "Live Markdown" })).toBeChecked();
  await expect(page.locator(".live-markdown .live-bullet").first()).toBeVisible();
  const boxes = page.locator(".live-markdown input.live-task");
  await expect(boxes).toHaveCount(2);
  await boxes.first().click();
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect.poll(() => readFile(join(base, "ws", "meetings", "2026-11-24 kickoff.md"), "utf8")).toContain("- [x] Hein builds the calendar view");
});

test("timetable: Fit week shows the whole range without scrolling, remembers the choice, and the header stays", async ({ page }) => {
  svc = await startService(join(base, "profile"), join(base, "ws"), ["--init-sample"]);
  await page.setViewportSize({ width: 1360, height: 700 });
  await page.goto(await launchUrl(svc));
  await page.goto(`http://127.0.0.1:${svc.port}/timetable`);
  const grid = page.locator(".tt-scroll");
  const overflow = () => grid.evaluate((el) => el.scrollHeight - el.clientHeight);
  await expect(page.getByRole("gridcell").first()).toBeVisible();
  expect(await overflow()).toBeGreaterThan(40); // the usual grid scrolls
  const fit = page.getByRole("button", { name: "Fit week" });
  await fit.click();
  await expect(fit).toHaveAttribute("aria-pressed", "true");
  await expect.poll(overflow).toBeLessThanOrEqual(1);
  // The page itself does not scroll: the week's title stays on screen.
  expect(await page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight)).toBeLessThanOrEqual(1);
  await page.reload();
  await expect(page.getByRole("button", { name: "Fit week" })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Fit week" }).click();
  await expect.poll(overflow).toBeGreaterThan(40);
});

test("home: Temporal's dashboard greets for the hour, ticks off today's tasks, adds one, and opens the shortcuts", async ({ page }) => {
  svc = await startService(join(base, "profile"), join(base, "ws"), ["--init-sample"]);
  const api = await apiSession(svc);
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
  const projects = (await api("GET", "/projects")).body.projects as Array<{ id: string; key: string }>;
  await api("POST", "/issues", { projectId: projects[0]!.id, title: "Fictional reading for today", due: { date: today } });
  await page.setViewportSize({ width: 1360, height: 900 });
  await page.goto(await launchUrl(svc));
  await expect(page.locator(".home-greeting")).toHaveText(/^(Working late|Early start|Good morning|Good afternoon|Good evening|Winding down)$/);
  await expect(page.getByRole("heading", { name: "What do you need?" })).toBeVisible();
  const tasks = page.getByRole("region", { name: "Today's tasks" });
  await expect(tasks).toContainText("Fictional reading for today");
  const key = (await api("GET", "/issues")).body.issues.find((i: { title: string }) => i.title === "Fictional reading for today").key as string;
  await tasks.getByRole("button", { name: `Mark ${key} done` }).click();
  await expect.poll(async () => (await api("GET", `/issues/${key}`)).body.status).toBe("done");
  await expect(tasks).not.toContainText("Fictional reading for today");

  // Add a task asks in the Add issue popup, due today (DEC-139).
  await tasks.getByRole("button", { name: "Add a task for today" }).click();
  const addTask = page.getByRole("dialog", { name: "Add issue" });
  await expect(addTask.getByRole("textbox", { name: "Issue title" })).toBeFocused();
  await expect(addTask.getByLabel("Due date")).toHaveValue(today);
  await addTask.getByRole("textbox", { name: "Issue title" }).fill("Fictional errand");
  await addTask.getByRole("textbox", { name: "Issue title" }).press("Control+Enter");
  await expect(addTask).toHaveCount(0);
  await expect(tasks).toContainText("Fictional errand");
  await expect(tasks.getByRole("button", { name: "Add a task for today" })).toBeFocused();

  await page.getByRole("button", { name: "Keyboard shortcuts" }).click();
  await expect(page.getByRole("dialog", { name: "Keyboard shortcuts" })).toBeVisible();
});

test("board: Switch board lists every project and offers Add project; Board actions rename and open the calendar", async ({ page }) => {
  svc = await startService(join(base, "profile"), join(base, "ws"), ["--init-sample"]);
  const api = await apiSession(svc);
  await api("POST", "/projects", { key: "FIC", name: "Fictional side project" });
  await page.goto(await launchUrl(svc));
  await page.goto(`http://127.0.0.1:${svc.port}/projects/NEX`);
  await page.getByRole("button", { name: "Switch board" }).click();
  const menu = page.getByRole("menu");
  await expect(menu.getByRole("menuitem")).toHaveText([/Nexus hackathon/, /Fictional side project/, /Add project/]);
  await menu.getByRole("menuitem", { name: /Fictional side project/ }).click();
  await expect(page).toHaveURL(/\/projects\/FIC$/);
  await expect(page.getByRole("heading", { name: "FIC Fictional side project" })).toBeVisible();

  await page.getByRole("button", { name: "Board actions" }).click();
  await page.getByRole("menuitem", { name: "Rename project" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Board actions" }).click();
  await page.getByRole("menuitem", { name: "Show on the calendar" }).click();
  await expect(page).toHaveURL(/\/calendar\?project=prj_/);

  await page.goto(`http://127.0.0.1:${svc.port}/projects/NEX`);
  await page.getByRole("button", { name: "Switch board" }).click();
  await page.getByRole("menuitem", { name: /Add project/ }).click();
  // It opens Projects' Add project popup, its Key ready to type (DEC-139).
  await expect(page.getByRole("dialog", { name: "Add project" }).getByLabel("Key")).toBeFocused();
  await expect.poll(() => new URL(page.url()).search).toBe("");
});

test("keys: outside a text field, / searches and 1 to 9 open the side bar's sections in order", async ({ page }) => {
  svc = await startService(join(base, "profile"), join(base, "ws"), ["--init-sample"]);
  await page.setViewportSize({ width: 1360, height: 900 });
  await page.goto(await launchUrl(svc));
  await expect(page.getByRole("heading", { name: "What do you need?" })).toBeVisible();
  await page.locator("body").press("8"); // Home, Chat, Agents, Capabilities, Scheduled jobs, Artefacts, Messaging, Notes
  await expect(page).toHaveURL(/\/notes$/);
  await page.locator("body").press("9"); // … Graph
  await expect(page).toHaveURL(/\/graph$/);
  await page.locator("body").press("/");
  await expect(page.getByRole("dialog", { name: "Search notes, issues and pages" })).toBeVisible();
  // Typing a digit in the search box types it.
  await page.keyboard.type("1");
  await expect(page).toHaveURL(/\/graph$/);
});

test("calendar: a busy day in the month shows how many more it holds, and opens that day", async ({ page }) => {
  svc = await startService(join(base, "profile"), join(base, "ws"), ["--init-sample"]);
  const api = await apiSession(svc);
  for (let i = 0; i < 7; i++) {
    await api("POST", "/events", { title: `Fictional meeting ${i + 1}`, reminder: false,
      start: { dateTime: `2026-12-16T${String(9 + i).padStart(2, "0")}:00:00.000Z`, timeZone: "Europe/London" }, end: null });
  }
  await page.setViewportSize({ width: 1360, height: 800 });
  await page.goto(await launchUrl(svc));
  await page.goto(`http://127.0.0.1:${svc.port}/calendar?view=month&month=2026-12`);
  const cell = page.locator('li.day[data-date="2026-12-16"]');
  // Every event stays in the page; the ones the cell cannot show are counted.
  await expect(cell.locator(".cal-event")).toHaveCount(7);
  const more = cell.getByRole("button", { name: /^\+\d more$/ });
  await expect(more).toBeVisible();
  await more.click();
  await expect(page).toHaveURL(/view=day/);
  await expect(page).toHaveURL(/date=2026-12-16/);
});

test("boards: archive hides a board and its issues from the side bar, switcher and Home; restore brings it back; delete needs its key", async ({ page }) => {
  svc = await startService(join(base, "profile"), join(base, "ws"), ["--init-sample"]);
  const api = await apiSession(svc);
  await api("POST", "/projects", { key: "FIC", name: "Fictional side project" });
  await page.setViewportSize({ width: 1360, height: 900 });
  await page.goto(await launchUrl(svc));
  // Boards are listed on Projects; the side bar holds only pages (2 December).
  await page.goto(`http://127.0.0.1:${svc.port}/projects`);
  const rail = page.getByRole("list", { name: "Boards" });
  await expect(rail.getByRole("link", { name: /Nexus hackathon/ })).toBeVisible();

  // Archive NEX from its board menu.
  await page.goto(`http://127.0.0.1:${svc.port}/projects/NEX`);
  await page.getByRole("button", { name: "Board actions" }).click();
  await page.getByRole("menuitem", { name: "Archive board" }).click();
  await page.getByRole("dialog", { name: "Archive NEX" }).getByRole("button", { name: "Archive board" }).click();
  await expect(page).toHaveURL(/\/projects$/);
  await expect(rail.getByRole("link", { name: /Nexus hackathon/ })).toHaveCount(0);
  const archived = page.getByRole("region", { name: "Archived" });
  await expect(archived).toContainText("Nexus hackathon");
  expect((await api("GET", "/issues/NEX-1")).status).toBe(200); // its issues are kept
  await page.goto(`http://127.0.0.1:${svc.port}/`);
  await expect(page.getByRole("region", { name: "Due soon" })).not.toContainText("NEX-1");

  // Restore it from Projects.
  await page.goto(`http://127.0.0.1:${svc.port}/projects`);
  await page.getByRole("button", { name: "Restore NEX" }).click();
  await expect(rail.getByRole("link", { name: /Nexus hackathon/ })).toBeVisible();

  // Delete FIC: the button waits for its key.
  await page.goto(`http://127.0.0.1:${svc.port}/projects/FIC`);
  await page.getByRole("button", { name: "Board actions" }).click();
  await page.getByRole("menuitem", { name: "Delete board" }).click();
  const dialog = page.getByRole("dialog", { name: "Delete FIC" });
  const remove = dialog.getByRole("button", { name: "Delete board" });
  await expect(remove).toBeDisabled();
  await dialog.getByRole("textbox").fill("fic");
  await remove.click();
  await expect(page).toHaveURL(/\/projects$/);
  expect(((await api("GET", "/projects")).body.projects as Array<{ key: string }>).map((p) => p.key)).toEqual(["NEX"]);
});

test("2 December: Add issue is a popup that keeps the board; a card deletes after asking; a note archives, deletes to Recently deleted and is deleted for good", async ({ page }) => {
  svc = await startService(join(base, "profile"), join(base, "ws"), ["--init-sample"]);
  const api = await apiSession(svc);
  await page.setViewportSize({ width: 1360, height: 900 });
  await page.goto(await launchUrl(svc));
  await page.goto(`http://127.0.0.1:${svc.port}/projects/NEX`);

  // Add issue: title, priority and a checklist item, then Ctrl+Enter; the board stays put.
  await page.getByRole("button", { name: "Add issue", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Add issue" });
  await dialog.getByRole("textbox", { name: "Issue title" }).fill("Fictional poster");
  await dialog.getByLabel("Priority").selectOption("high");
  await dialog.getByRole("textbox", { name: "New checklist item" }).fill("Draft the layout");
  await dialog.getByRole("textbox", { name: "New checklist item" }).press("Enter");
  await expect(dialog.getByRole("button", { name: "Remove Draft the layout" })).toBeVisible();
  await dialog.getByRole("textbox", { name: "Issue title" }).press("Control+Enter");
  await expect(dialog).toBeHidden();
  await expect(page).toHaveURL(/\/projects\/NEX$/);
  await expect(page.locator(".board-announce")).toHaveText("NEX-2 created in To do.");
  expect((await api("GET", "/issues/NEX-2")).body).toMatchObject({ priority: "high", checklist: [{ text: "Draft the layout", done: false }] });

  // A card's Delete asks first; Cancel keeps it.
  await page.getByTestId("card-NEX-2").hover();
  await page.getByRole("button", { name: "Delete NEX-2" }).click();
  const confirm = page.getByRole("dialog", { name: "Delete NEX-2?" });
  await confirm.getByRole("button", { name: "Cancel" }).click();
  await expect(page.getByTestId("card-NEX-2")).toBeVisible();
  await page.getByRole("button", { name: "Delete NEX-2" }).click();
  await confirm.getByRole("button", { name: "Delete issue" }).click();
  await expect(page.getByTestId("card-NEX-2")).toHaveCount(0);
  expect((await api("GET", "/issues/NEX-2")).status).toBe(404);

  // A note's right-click menu: Archive takes it out of the list until it is restored.
  await api("POST", "/notes", { path: "Birch.md", content: "# Birch\n\nFictional" });
  await api("POST", "/notes", { path: "Rowan.md", content: "# Rowan\n\nFictional" });
  await page.goto(`http://127.0.0.1:${svc.port}/notes`);
  const files = page.getByRole("list", { name: "Note files", exact: true });
  await files.getByTitle("Birch.md", { exact: true }).click({ button: "right" });
  await page.getByRole("menuitem", { name: "Archive" }).click();
  await expect(files.getByTitle("Birch.md", { exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "Archive", exact: true }).click();
  const archive = page.getByRole("dialog", { name: "Archive", exact: true });
  await archive.getByRole("button", { name: "Restore Birch.md" }).click();
  await expect(files.getByTitle("Birch.md", { exact: true })).toHaveAttribute("aria-current", "page");

  // Delete asks first, then the note waits 30 days in Recently deleted; Delete now ends that.
  await files.getByTitle("Rowan.md", { exact: true }).click({ button: "right" });
  await page.getByRole("menuitem", { name: "Delete", exact: true }).click();
  await page.getByRole("dialog", { name: "Delete Rowan?" }).getByRole("button", { name: "Delete", exact: true }).click();
  await expect(files.getByTitle("Rowan.md", { exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "Recently deleted", exact: true }).click();
  const bin = page.getByRole("dialog", { name: "Recently deleted", exact: true });
  await expect(bin).toContainText("30 days left");
  await bin.getByRole("button", { name: "Delete Rowan.md now" }).click();
  await page.getByRole("dialog", { name: "Delete Rowan for good?" }).getByRole("button", { name: "Delete for good" }).click();
  await expect(bin).toContainText("Nothing was deleted recently.");
  expect((await api("GET", "/trash")).body.entries).toEqual([]);
});
