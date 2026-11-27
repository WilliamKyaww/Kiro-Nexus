// Wireframe features, stream A: calendar events, the agenda, event reminders that open the
// event, and the Scheduled list (Requirements 4 to 7 and 13.1). AI is off throughout, and
// every workspace is a disposable copy of the fictional sample.
import { cp, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { apiSession, launchUrl, startService, tempDir, type Service } from "./support";

// Times in lists are shown in the browser's zone; the fictional workspace is in London too.
test.use({ timezoneId: "Europe/London" });
let base: string;
let svc: Service | null = null;
test.beforeEach(async () => { base = await tempDir("nexus-wf-cal-"); });
test.afterEach(async () => { await svc?.stop(); svc = null; await rm(base, { recursive: true, force: true }).catch(() => undefined); });

const EVT = "evt_01KAR5Y3S2M8Q4K7Y2C9X5V6E1";
const go = (page: Page, path: string) => page.goto(`http://127.0.0.1:${svc!.port}${path}`);
const day = (page: Page, date: string) => page.locator(`li.day[data-date="${date}"]`);
const toast = (page: Page) => page.getByTestId("reminder-toast");
async function setClock(s: Service, now: string): Promise<Array<{ kind: string; targetKey: string; targetId: string }>> {
  const info = JSON.parse(await readFile(join(s.profile, "service.json"), "utf8"));
  const res = await fetch(`http://127.0.0.1:${s.port}/api/v1/control/clock`, { method: "POST", headers: { authorization: `Bearer ${info.controlSecret}`, "content-type": "application/json" }, body: JSON.stringify({ now }) });
  return (await res.json()).delivered;
}
const calendarOnDisk = async (ws: string) => JSON.parse(await readFile(join(ws, ".nexus", "calendar.json"), "utf8")) as { events: Array<Record<string, unknown>> };
const KICKOFF = "meetings/2026-11-24 kickoff.md";
/** A copy of the sample with a hand-written calendar file, as another tool might leave it. */
async function workspaceWithEvents(ws: string, events: unknown[]) {
  await cp(join(process.cwd(), "samples", "meeting-workspace"), ws, { recursive: true });
  await writeFile(join(ws, ".nexus", "calendar.json"), JSON.stringify({ schemaVersion: 1, events }, null, 2) + "\n");
}

test("an event reminder opens the calendar on its month with the event shown and focused, and a deleted event says so", async ({ page }) => {
  const ws = join(base, "ws");
  await workspaceWithEvents(ws, [{ id: EVT, title: "Demo rehearsal", start: { dateTime: "2026-12-02T15:00:00.000Z", timeZone: "Europe/London" }, end: null, reminder: true }]);
  svc = await startService(join(base, "profile"), ws, [], { NEXUS_TEST_CLOCK: "2026-12-02T13:00:00.000Z" });
  await page.goto(await launchUrl(svc));
  await expect(page.getByRole("heading", { name: "What do you need?" })).toBeVisible();
  // 60 minutes before 15:00 London (GMT in December).
  expect(await setClock(svc, "2026-12-02T14:00:30.000Z")).toEqual([expect.objectContaining({ kind: "event", targetKey: "2026-12", targetId: EVT })]);
  await expect(toast(page)).toContainText("Demo rehearsal: Starts at 15:00");
  await toast(page).getByRole("button", { name: "Open" }).click();
  await expect(page).toHaveURL(new RegExp(`/calendar\\?month=2026-12&event=${EVT}`));
  await expect(page.getByRole("heading", { name: "December 2026" })).toBeVisible();
  const entry = day(page, "2026-12-02").getByRole("button", { name: /Demo rehearsal/ });
  await expect(entry).toBeFocused();
  await expect(entry).toHaveAttribute("aria-current", "true");
  await expect(entry).toContainText("15:00");

  // The event is deleted outside Nexus; the same reminder now says so on the calendar.
  await writeFile(join(ws, ".nexus", "calendar.json"), JSON.stringify({ schemaVersion: 1, events: [] }, null, 2) + "\n");
  await go(page, "/notifications");
  await page.getByTestId("delivery-event").getByRole("link", { name: "Demo rehearsal" }).click();
  await expect(page).toHaveURL(/\/calendar\?month=2026-12&event=/);
  await expect(page.getByRole("alert").filter({ hasText: "This event no longer exists" })).toBeVisible();
});

test("at 390 px the calendar opens in Agenda unless the URL asks for Month", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const ws = join(base, "ws");
  svc = await startService(join(base, "profile"), ws, ["--init-sample"]);
  await page.goto(await launchUrl(svc));
  await expect(page.getByRole("heading", { name: "What do you need?" })).toBeVisible();
  await go(page, "/calendar");
  const views = page.getByRole("group", { name: "Calendar view" });
  await expect(views.getByRole("button", { name: "Agenda" })).toHaveAttribute("aria-pressed", "true");
  await expect(views.getByRole("button", { name: "Month" })).toHaveAttribute("aria-pressed", "false");
  await go(page, "/calendar?view=month&month=2026-12");
  await expect(views.getByRole("button", { name: "Month" })).toHaveAttribute("aria-pressed", "true");
  await expect(day(page, "2026-12-05").getByRole("button", { name: /NEX-1/ })).toBeVisible();
});

test("events: create one by keyboard, see it on its day, open its note, edit it, and delete it after confirming", async ({ page }) => {
  const ws = join(base, "ws");
  svc = await startService(join(base, "profile"), ws, ["--init-sample"]);
  await page.goto(await launchUrl(svc));
  await expect(page.getByText("AI is off", { exact: true })).toBeVisible();
  await go(page, "/calendar?month=2026-12");

  // Escape closes the form and gives focus back to the button that opened it.
  await page.getByRole("button", { name: "New event" }).focus();
  await page.keyboard.press("Enter");
  const create = page.getByRole("dialog", { name: "New event" });
  await expect(create.getByLabel("Title", { exact: true })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(create).toHaveCount(0);
  await expect(page.getByRole("button", { name: "New event" })).toBeFocused();

  await page.keyboard.press("Enter");
  await expect(create.getByLabel("Title", { exact: true })).toBeFocused();
  await page.keyboard.type("Demo rehearsal");
  await page.keyboard.press("Tab");
  await expect(create.getByLabel("All day", { exact: true })).toBeFocused();
  await page.keyboard.press("Space"); // now a timed event
  await create.getByLabel("Date", { exact: true }).fill("2026-12-02");
  await create.getByLabel("Start", { exact: true }).fill("15:00");
  await create.getByLabel("End", { exact: true }).fill("16:00");
  await expect(create).toContainText("Times are in Europe/London.");
  await create.getByLabel("Linked note", { exact: true }).selectOption(KICKOFF);
  await expect(create.getByLabel("Remind me", { exact: true })).toBeChecked();
  await create.getByLabel("Title", { exact: true }).press("Enter"); // saves
  await expect(create).toHaveCount(0);
  const entry = day(page, "2026-12-02").getByRole("button", { name: /Demo rehearsal/ });
  await expect(entry).toContainText("15:00");
  await expect(day(page, "2026-12-02")).toHaveAttribute("aria-label", /^Wednesday 2 December(, today)?, 1 item$/);
  const [stored] = (await calendarOnDisk(ws)).events;
  expect(stored).toMatchObject({ title: "Demo rehearsal", start: { dateTime: "2026-12-02T15:00:00.000Z", timeZone: "Europe/London" },
    end: { dateTime: "2026-12-02T16:00:00.000Z", timeZone: "Europe/London" }, reminder: true, notePath: KICKOFF, revision: 1 });

  // Its details, and the linked note.
  await entry.click();
  await expect(entry).toHaveAttribute("aria-expanded", "true");
  await expect(page.getByText("Wed 2 Dec 2026, 15:00 to 16:00 (Europe/London)")).toBeVisible();
  await page.getByRole("link", { name: "Open 2026-11-24 kickoff" }).click();
  await expect(page.getByRole("heading", { name: "Kickoff, 24 November 2026" })).toBeVisible();

  // Edit: all day over two days, with no reminder.
  await go(page, "/calendar?month=2026-12");
  await day(page, "2026-12-02").getByRole("button", { name: /Demo rehearsal/ }).click();
  await page.getByRole("button", { name: "Edit event" }).click();
  const edit = page.getByRole("dialog", { name: "Edit event" });
  await expect(edit.getByLabel("Title", { exact: true })).toHaveValue("Demo rehearsal");
  await expect(edit.getByLabel("Start", { exact: true })).toHaveValue("15:00");
  await edit.getByLabel("All day", { exact: true }).check();
  await edit.getByLabel("Date", { exact: true }).fill("2026-12-03");
  await edit.getByLabel("End", { exact: true }).fill("2026-12-04");
  await edit.getByLabel("Remind me", { exact: true }).uncheck();
  await edit.getByRole("button", { name: "Save event" }).click();
  await expect(edit).toHaveCount(0);
  for (const d of ["2026-12-03", "2026-12-04"]) await expect(day(page, d).getByRole("button", { name: /Demo rehearsal/ })).toBeVisible();
  await expect(day(page, "2026-12-02").getByRole("button", { name: /Demo rehearsal/ })).toHaveCount(0);
  await expect(day(page, "2026-12-03").getByRole("button", { name: /Demo rehearsal/ })).toBeFocused(); // the entry, where it moved to
  expect((await calendarOnDisk(ws)).events[0]).toMatchObject({ start: { date: "2026-12-03" }, end: { date: "2026-12-04" }, reminder: false, revision: 2 });

  // Delete asks first; "Don't delete" keeps it, and is where focus goes.
  await day(page, "2026-12-03").getByRole("button", { name: /Demo rehearsal/ }).click();
  await day(page, "2026-12-03").getByRole("button", { name: "Edit event" }).click();
  await edit.getByRole("button", { name: "Delete event" }).click();
  const confirm = edit.getByRole("group", { name: /Delete “Demo rehearsal”\?/ });
  await expect(confirm.getByRole("button", { name: "Don't delete" })).toBeFocused();
  await confirm.getByRole("button", { name: "Don't delete" }).click();
  expect((await calendarOnDisk(ws)).events).toHaveLength(1);
  await edit.getByRole("button", { name: "Delete event" }).click();
  await confirm.getByRole("button", { name: "Yes, delete event" }).click();
  await expect(edit).toHaveCount(0);
  await expect(page.getByRole("button", { name: /Demo rehearsal/ })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "New event" })).toBeFocused();
  expect((await calendarOnDisk(ws)).events).toEqual([]);
});

test("events: the New menu's link opens the form focused, a stale edit offers both versions, and an invalid file blocks writes", async ({ page, browser }) => {
  const ws = join(base, "ws");
  await workspaceWithEvents(ws, [{ id: EVT, title: "Judging call", start: { date: "2026-12-04" } }]);
  svc = await startService(join(base, "profile"), ws);
  await page.goto(await launchUrl(svc));
  await expect(page.getByRole("heading", { name: "What do you need?" })).toBeVisible();

  // /calendar?new=event (the shell's New menu).
  await go(page, "/calendar?new=event");
  const create = page.getByRole("dialog", { name: "New event" });
  await expect(create.getByLabel("Title", { exact: true })).toBeFocused();
  await expect(page).not.toHaveURL(/new=event/);
  await create.getByRole("button", { name: "Cancel" }).click();

  // This tab opens the hand-written event (revision 0); another tab saves first.
  await go(page, "/calendar?month=2026-12");
  await day(page, "2026-12-04").getByRole("button", { name: /Judging call/ }).click();
  await page.getByRole("button", { name: "Edit event" }).click();
  const edit = page.getByRole("dialog", { name: "Edit event" });
  await edit.getByLabel("Title", { exact: true }).fill("Judging call with Hein");
  const other = await (await browser.newContext({ timezoneId: "Europe/London" })).newPage();
  await other.goto(await launchUrl(svc));
  await expect(other.getByRole("heading", { name: "What do you need?" })).toBeVisible();
  await other.goto(`http://127.0.0.1:${svc.port}/calendar?month=2026-12`);
  await day(other, "2026-12-04").getByRole("button", { name: /Judging call/ }).click();
  await other.getByRole("button", { name: "Edit event" }).click();
  await other.getByRole("dialog", { name: "Edit event" }).getByLabel("Date", { exact: true }).fill("2026-12-05");
  await other.getByRole("dialog", { name: "Edit event" }).getByRole("button", { name: "Save event" }).click();
  await expect.poll(async () => (await calendarOnDisk(ws)).events[0]).toMatchObject({ start: { date: "2026-12-05" }, revision: 1 });

  await edit.getByRole("button", { name: "Save event" }).click();
  await expect(edit.getByRole("alert")).toContainText("Someone else changed this event since you opened it. Theirs: Judging call, All day, Sat 5 Dec 2026. Yours is not saved.");
  expect((await calendarOnDisk(ws)).events[0]).toMatchObject({ title: "Judging call", revision: 1 });
  await edit.getByRole("button", { name: "Keep mine" }).click();
  await expect(edit).toHaveCount(0);
  // Mine is saved over theirs, knowingly. Changed on purpose (R7-6, R7-7): a save sends only
  // the fields this form changed, so my title goes over theirs and their date (5 December),
  // which I did not touch, stays.
  expect((await calendarOnDisk(ws)).events[0]).toMatchObject({ title: "Judging call with Hein", start: { date: "2026-12-05" }, revision: 2 });
  await expect(day(other, "2026-12-05").getByRole("button", { name: /Judging call with Hein/ })).toBeVisible(); // the other tab follows

  // An invalid row written outside Nexus: shown, and nothing can be written until it is fixed.
  await go(page, "/calendar?month=2026-12");
  await expect(page.getByRole("button", { name: "New event" })).toBeEnabled();
  const good = (await calendarOnDisk(ws)).events[0]!;
  await writeFile(join(ws, ".nexus", "calendar.json"), JSON.stringify({ schemaVersion: 1, events: [good, { id: "evt_01KAR5Y3S2M8Q4K7Y2C9X5V6E2", title: "Nowhere", start: { dateTime: "2026-12-06T10:00:00.000Z", timeZone: "Mars/Olympus" } }] }, null, 2) + "\n");
  const problems = page.getByRole("region", { name: "Nexus will not change the calendar until its file is fixed" });
  await expect(problems).toContainText('evt_01KAR5Y3S2M8Q4K7Y2C9X5V6E2: Nexus does not recognise the time zone "Mars/Olympus" in its start.');
  await expect(page.getByRole("button", { name: "New event" })).toBeDisabled();
  await expect(day(page, "2026-12-05").getByRole("button", { name: /Judging call with Hein/ })).toBeVisible();
  await day(page, "2026-12-05").getByRole("button", { name: /Judging call with Hein/ }).click();
  await expect(page.getByRole("button", { name: "Edit event" })).toBeDisabled();
  // Fixed outside Nexus: writes are offered again.
  await writeFile(join(ws, ".nexus", "calendar.json"), JSON.stringify({ schemaVersion: 1, events: [good] }, null, 2) + "\n");
  await expect(problems).toHaveCount(0);
  await expect(page.getByRole("button", { name: "New event" })).toBeEnabled();
});

test("the agenda lists days from today in time order, marks a pending date, and Notifications lists what is scheduled", async ({ page }) => {
  const NOW = "2026-12-01T08:00:00.000Z";
  const ws = join(base, "ws");
  await workspaceWithEvents(ws, [
    { id: "evt_01KAR5Y3S2M8Q4K7Y2C9X5V6E3", title: "Demo rehearsal", start: { dateTime: "2026-12-02T15:00:00.000Z", timeZone: "Europe/London" }, end: { dateTime: "2026-12-02T16:00:00.000Z", timeZone: "Europe/London" } },
    { id: "evt_01KAR5Y3S2M8Q4K7Y2C9X5V6E4", title: "Hack day", start: { date: "2026-12-02" } },
    { id: "evt_01KAR5Y3S2M8Q4K7Y2C9X5V6E5", title: "Stand-up", start: { dateTime: "2026-12-02T09:30:00.000Z", timeZone: "Europe/London" } },
    { id: "evt_01KAR5Y3S2M8Q4K7Y2C9X5V6E6", title: "Last retro", start: { date: "2026-11-20" } },
  ]);
  svc = await startService(join(base, "profile"), ws, [], { NEXUS_TEST_CLOCK: NOW });
  await page.clock.setFixedTime(new Date(NOW)); // the page's today is the service's today
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(await launchUrl(svc));
  await expect(page.getByRole("heading", { name: "What do you need?" })).toBeVisible();
  const api = await apiSession(svc);
  await api("POST", "/review/demo"); // proposes 3 December for NEX-1 (accepted: 5 December)

  await go(page, "/calendar");
  await expect(page.getByRole("heading", { name: "Agenda" })).toBeVisible();
  const agenda = page.locator("ol.agenda");
  await expect(agenda.locator("li.agenda-day")).toHaveCount(3);
  const entries = (date: string) => agenda.locator(`li.agenda-day[data-date="${date}"] li.agenda-entry`);
  await expect(entries("2026-12-02")).toHaveText([/^All day\s*Hack day/, /^09:30\s*09:30 Stand-up/, /^15:00\s*15:00 Demo rehearsal/]);
  await expect(agenda.locator('li.agenda-day[data-date="2026-12-03"]').getByTestId("proposed-NEX-1")).toContainText("Proposed");
  await expect(agenda.locator('li.agenda-day[data-date="2026-12-05"]').getByTestId("due-NEX-1")).toBeVisible();
  await expect(agenda).not.toContainText("Last retro");
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);

  // The switch keeps the choice in the URL.
  await page.getByRole("group", { name: "Calendar view" }).getByRole("button", { name: "Month" }).click();
  await expect(page).toHaveURL(/view=month/);
  await expect(page.getByRole("heading", { name: "December 2026" })).toBeVisible();

  // Scheduled: soonest first, from accepted dates only, and the pending date is explained.
  await go(page, "/notifications");
  const scheduled = page.getByRole("region", { name: "Scheduled" });
  await expect(scheduled.getByRole("listitem")).toHaveText([
    /^Stand-up · Starts Wed 2 Dec 2026 09:30 · reminds Wed 2 Dec,? 08:30$/,
    /^Hack day · Starts Wed 2 Dec 2026 · reminds Wed 2 Dec,? 09:00$/,
    /^Demo rehearsal · Starts Wed 2 Dec 2026 15:00 · reminds Wed 2 Dec,? 14:00$/,
    /^NEX-1 Build calendar view · Due Sat 5 Dec 2026 · reminds Sat 5 Dec,? 09:00 stays at Sat 5 Dec 2026 until the new date is accepted$/,
  ]);
  // Accepting the date moves the reminder, and the list follows without a reload.
  const changes = (await api("GET", "/review/changes?state=open")).body.changes as Array<{ changeId: string; field: string | null }>;
  await api("POST", `/review/changes/${changes.find((c) => c.field === "due")!.changeId}/accept`);
  await expect(scheduled.getByTestId("scheduled-issue")).toHaveText(/^NEX-1 Build calendar view · Due Thu 3 Dec 2026 · reminds Thu 3 Dec,? 09:00$/);
  // An event's entry opens it on the calendar.
  await scheduled.getByRole("link", { name: "Stand-up" }).click();
  await expect(page).toHaveURL(/\/calendar\?month=2026-12&event=evt_01KAR5Y3S2M8Q4K7Y2C9X5V6E5/);
  await expect(page.getByRole("button", { name: /Stand-up/ })).toBeFocused();
});
