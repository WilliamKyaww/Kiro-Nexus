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

test("day and week share the schedule, with timed slots, overlap, and a narrow day picker", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-12-02T12:10:00.000Z"));
  const ws = join(base, "ws");
  const inLondon = (clock: string) => ({ dateTime: `2026-12-02T${clock}:00.000Z`, timeZone: "Europe/London" });
  await workspaceWithEvents(ws, [
    { id: EVT, title: "Venue walkthrough", start: inLondon("09:00"), end: inLondon("11:00") },
    { id: "evt_01KAR5Y3S2M8Q4K7Y2C9X5V6E2", title: "Lighting review", start: inLondon("10:00"), end: inLondon("11:00") },
    { id: "evt_01KAR5Y3S2M8Q4K7Y2C9X5V6E3", title: "Room booking", start: { date: "2026-12-02" } },
  ]);
  svc = await startService(join(base, "profile"), ws);
  await page.goto(await launchUrl(svc));
  await go(page, "/calendar?view=week&date=2026-12-02");
  const timetable = page.getByRole("region", { name: "Timetable" });
  const timed = timetable.getByRole("group", { name: "Timed events on Wednesday 2 December" });
  const a = timed.getByRole("button", { name: /Venue walkthrough/ });
  const b = timed.getByRole("button", { name: /Lighting review/ });
  await expect(a).toBeVisible();
  await expect(b).toBeVisible();
  const first = (await a.boundingBox())!;
  const second = (await b.boundingBox())!;
  expect(second.x).toBeGreaterThan(first.x + first.width - 1);
  expect(first.height).toBeGreaterThan(second.height * 1.9);
  await expect(timetable.getByRole("img", { name: "Current time 12:10" })).toBeVisible();
  await expect(timetable.getByRole("button", { name: "Room booking" })).toBeVisible();
  await expect(timetable.getByRole("button", { name: /NEX-1/ })).toBeVisible();

  const slot = timed.getByRole("button", { name: "Add event at 14:00 on Wednesday 2 December" });
  await slot.click();
  const form = page.getByRole("dialog", { name: "Add event" });
  await expect(form.getByLabel("Date", { exact: true })).toHaveValue("2026-12-02");
  await expect(form.getByLabel("Start", { exact: true })).toHaveValue("14:00");
  await form.getByLabel("Title", { exact: true }).fill("Pack the exhibition kit");
  await form.getByLabel("End", { exact: true }).fill("15:00");
  await form.getByRole("button", { name: "Add event" }).click();
  await expect(form).toHaveCount(0);
  await expect(timed.getByRole("button", { name: /Pack the exhibition kit/ })).toBeVisible();
  expect((await calendarOnDisk(ws)).events).toContainEqual(expect.objectContaining({ title: "Pack the exhibition kit", start: inLondon("14:00") }));
  if (process.env.NEXUS_TEMPORAL_SHOTS) await page.screenshot({ path: `${process.env.NEXUS_TEMPORAL_SHOTS}/week.png` });

  await page.getByRole("button", { name: "Next week" }).click();
  await expect(a).toHaveCount(0);
  await page.getByRole("button", { name: "Today", exact: true }).click();
  await expect(a).toBeVisible();
  await page.getByRole("button", { name: "Week", exact: true }).press("d");
  await expect(page.getByRole("button", { name: "Day", exact: true })).toHaveAttribute("aria-pressed", "true");
  await page.getByLabel("Go to date").fill("2026-12-05");
  await expect(timetable.getByRole("button", { name: /NEX-1/ })).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("button", { name: "Week", exact: true }).click();
  await timetable.getByRole("group", { name: "Day of week" }).getByRole("button", { name: "Wednesday 2 December" }).click();
  await a.click();
  await expect(timetable.getByRole("button", { name: "Edit event" })).toBeInViewport({ ratio: 1 });
  expect((await page.locator(".timetable-block .event-details").boundingBox())!.x).toBeGreaterThanOrEqual(16);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  if (process.env.NEXUS_TEMPORAL_SHOTS) await page.screenshot({ path: `${process.env.NEXUS_TEMPORAL_SHOTS}/week-narrow.png` });
});

test("event classification and project filters use saved calendar records", async ({ page }) => {
  const ws = join(base, "ws");
  await workspaceWithEvents(ws, [{ id: EVT, title: "Unlinked room booking", start: { date: "2026-12-02" } }]);
  svc = await startService(join(base, "profile"), ws);
  await page.goto(await launchUrl(svc));
  await go(page, "/calendar?view=month&month=2026-12");
  await day(page, "2026-12-02").getByRole("button", { name: "Add event on Wednesday 2 December" }).click();
  const dialog = page.getByRole("dialog", { name: "Add event" });
  await expect(dialog.getByLabel("Date", { exact: true })).toHaveValue("2026-12-02");
  await dialog.getByLabel("Title", { exact: true }).fill("Venue logistics");
  await dialog.getByLabel("All day", { exact: true }).uncheck();
  await dialog.getByLabel("Start", { exact: true }).fill("13:00");
  await dialog.getByRole("button", { name: "45 min" }).click();
  await expect(dialog.getByLabel("End", { exact: true })).toHaveValue("13:45");
  await dialog.getByRole("combobox", { name: "Category", exact: true }).selectOption("meeting");
  await dialog.getByRole("combobox", { name: "Project", exact: true }).selectOption({ label: "NEX · Nexus hackathon" });
  await dialog.getByLabel("Location", { exact: true }).fill("Workshop 4");
  await dialog.getByLabel("Description", { exact: true }).fill("Confirm power and seating.");
  await dialog.getByLabel("Description", { exact: true }).press("Control+Enter");
  await expect(dialog).toHaveCount(0);
  const venue = page.getByRole("button", { name: /Venue logistics/ });
  await venue.click();
  await expect(page.getByText("Workshop 4", { exact: true })).toBeVisible();
  await expect(page.getByText("Confirm power and seating.", { exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "Open Nexus hackathon" })).toHaveAttribute("href", "/projects/NEX");
  const filter = page.getByRole("group", { name: "Calendar filters" });
  await filter.getByRole("combobox", { name: "Project", exact: true }).selectOption({ label: "NEX · Nexus hackathon" });
  await expect(page.getByRole("button", { name: "Unlinked room booking" })).toHaveCount(0);
  await expect(venue).toBeVisible();
  await filter.getByRole("combobox", { name: "Event category", exact: true }).selectOption("focus");
  await expect(venue).toHaveCount(0);
  await expect(page.getByRole("button", { name: /NEX-1/ })).toBeVisible();
  await filter.getByRole("combobox", { name: "Event category", exact: true }).selectOption("meeting");
  await filter.getByRole("combobox", { name: "Show", exact: true }).selectOption("events");
  await expect(page.getByRole("button", { name: /NEX-1/ })).toHaveCount(0);
  await page.getByRole("button", { name: "Week", exact: true }).click();
  await page.getByLabel("Go to date").fill("2026-12-02");
  await expect(venue).toBeVisible();
  const [previous, saved] = (await calendarOnDisk(ws)).events;
  expect(previous).toEqual({ id: EVT, title: "Unlinked room booking", start: { date: "2026-12-02" } });
  expect(saved).toMatchObject({ title: "Venue logistics", category: "meeting", location: "Workshop 4", description: "Confirm power and seating.", projectId: expect.stringMatching(/^prj_/) });
  const client = await apiSession(svc);
  const other = await apiSession(svc);
  const path = `/events/${saved!.id}`;
  expect((await client("PATCH", path, {
    baseRevision: saved!.revision, patch: { location: "Workshop 5" }, baseValues: { location: "Workshop 4" },
  })).status).toBe(200);
  expect((await client("PATCH", path, {
    baseRevision: saved!.revision, patch: { location: "Workshop 6" }, baseValues: { location: "Workshop 4" },
  })).status).toBe(409);
  expect((await other("GET", path)).body).toMatchObject({ location: "Workshop 5", projectId: saved!.projectId });
});

test("schedule work from an issue and return through its saved calendar event", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-12-02T12:00:00.000Z"));
  const ws = join(base, "ws");
  const profile = join(base, "profile");
  svc = await startService(profile, ws, ["--init-sample"]);
  await page.goto(await launchUrl(svc));
  await go(page, "/issues/NEX-1");
  await page.getByRole("link", { name: "Schedule work" }).click();
  const form = page.getByRole("dialog", { name: "Add event" });
  const title = form.getByLabel("Title", { exact: true });
  await expect(title).toHaveValue("Build calendar view");
  await expect(form.getByRole("combobox", { name: "Category", exact: true })).toHaveValue("focus");
  const issueChoice = form.getByRole("combobox", { name: "Linked issue" });
  await expect(issueChoice).toHaveValue(/^iss_/);
  await title.fill("Calendar build session");
  await page.keyboard.press("Escape");
  await expect(form.getByRole("button", { name: "Keep editing" })).toBeFocused();
  await form.getByRole("button", { name: "Keep editing" }).click();
  await expect(title).toHaveValue("Calendar build session");
  await form.getByLabel("Start", { exact: true }).fill("14:00");
  await form.getByRole("button", { name: "1 hour" }).click();
  await form.getByRole("button", { name: "Add event" }).click();
  await expect(form).toHaveCount(0);
  await svc.stop();
  svc = await startService(profile, ws);
  await page.goto(await launchUrl(svc));
  await go(page, "/calendar?view=day&date=2026-12-02");
  await page.getByRole("button", { name: /Calendar build session/ }).click();
  const back = page.getByRole("link", { name: "Open NEX-1" });
  await expect(back).toHaveAttribute("href", /\/issues\/NEX-1\?id=iss_/);
  if (process.env.NEXUS_TEMPORAL_SHOTS) await page.screenshot({ path: `${process.env.NEXUS_TEMPORAL_SHOTS}/work-block.png` });
  await back.click();
  await expect(page.getByLabel("Due date", { exact: true })).toHaveValue("2026-12-05");
});

test("weekly series retains wall time across DST, and the reminder opens the later occurrence", async ({ page }) => {
  const ws = join(base, "ws");
  svc = await startService(join(base, "profile"), ws, ["--init-sample"], { NEXUS_TEST_CLOCK: "2027-04-01T07:55:00.000Z" });
  await page.goto(await launchUrl(svc));
  await go(page, "/calendar?month=2027-03");
  await page.getByRole("button", { name: "Add event", exact: true }).click();
  const form = page.getByRole("dialog", { name: "Add event" });
  await form.getByLabel("Title", { exact: true }).fill("Release readiness");
  await form.getByLabel("Date", { exact: true }).fill("2027-03-25");
  await form.getByLabel("All day", { exact: true }).uncheck();
  await form.getByLabel("Start", { exact: true }).fill("10:00");
  await form.getByRole("button", { name: "1 hour" }).click();
  await form.getByRole("combobox", { name: "Repeat", exact: true }).selectOption("weekly");
  await form.getByRole("spinbutton", { name: "Occurrences" }).fill("3");
  await form.getByRole("button", { name: "Add event" }).click();
  await expect(form).toHaveCount(0);
  const [series] = (await calendarOnDisk(ws)).events;
  expect(series).toMatchObject({ repeatCount: 3, start: { dateTime: "2027-03-25T10:00:00.000Z" } });
  expect((await calendarOnDisk(ws)).events).toHaveLength(1);
  const id = String(series!.id);
  const api = await apiSession(svc);
  const ranged = await api("GET", "/calendar/events?from=2027-04-01&to=2027-04-01");
  expect(ranged.body.events).toEqual([expect.objectContaining({ id: `${id}.1`, start: { dateTime: "2027-04-01T09:00:00.000Z", timeZone: "Europe/London" } })]);
  expect(await setClock(svc, "2027-04-01T08:00:30.000Z")).toContainEqual(expect.objectContaining({ targetId: `${id}.1` }));
  await expect(toast(page)).toContainText("Release readiness: Starts at 10:00");
  await toast(page).getByRole("button", { name: "Open" }).click();
  const second = day(page, "2027-04-01").getByRole("button", { name: /Release readiness/ });
  await expect(second).toBeFocused();
  await expect(second).toHaveAttribute("aria-current", "true");
  await expect(day(page, "2027-04-08").getByRole("button", { name: /Release readiness/ })).toBeVisible();
  await page.getByRole("button", { name: "Edit series" }).click();
  const edit = page.getByRole("dialog", { name: "Edit weekly series" });
  await expect(edit.getByLabel("Date", { exact: true })).toHaveValue("2027-03-25");
  await edit.getByRole("spinbutton", { name: "Occurrences" }).fill("2");
  await edit.getByRole("button", { name: "Save event" }).click();
  await expect(edit).toHaveCount(0);
  await expect(day(page, "2027-04-08").getByRole("button", { name: /Release readiness/ })).toHaveCount(0);
  await expect(second).toBeVisible();
  await page.getByRole("button", { name: "Edit series" }).click();
  await edit.getByRole("button", { name: "Delete series", exact: true }).click();
  await page.getByRole("dialog", { name: /^Delete .*\?$/ }).getByRole("button", { name: "Delete series" }).click();
  await expect(second).toHaveCount(0);
  expect((await calendarOnDisk(ws)).events).toEqual([]);
});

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
  await page.getByRole("button", { name: "Add event", exact: true }).focus();
  await page.keyboard.press("Enter");
  const create = page.getByRole("dialog", { name: "Add event" });
  await expect(create.getByLabel("Title", { exact: true })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(create).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Add event", exact: true })).toBeFocused();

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

  // Delete asks first, in a popup (DEC-138); Cancel keeps it, and is where focus goes.
  await day(page, "2026-12-03").getByRole("button", { name: /Demo rehearsal/ }).click();
  await day(page, "2026-12-03").getByRole("button", { name: "Edit event" }).click();
  await edit.getByRole("button", { name: "Delete event" }).click();
  const confirm = page.getByRole("dialog", { name: "Delete Demo rehearsal?" });
  await expect(confirm.getByRole("button", { name: "Cancel" })).toBeFocused();
  await confirm.getByRole("button", { name: "Cancel" }).click();
  await expect(confirm).toHaveCount(0);
  expect((await calendarOnDisk(ws)).events).toHaveLength(1);
  await edit.getByRole("button", { name: "Delete event" }).click();
  await confirm.getByRole("button", { name: "Delete event" }).click();
  await expect(edit).toHaveCount(0);
  await expect(page.getByRole("button", { name: /Demo rehearsal/ })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Add event", exact: true })).toBeFocused();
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
  const create = page.getByRole("dialog", { name: "Add event" });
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
  await expect(page.getByRole("button", { name: "Add event", exact: true })).toBeEnabled();
  const good = (await calendarOnDisk(ws)).events[0]!;
  await writeFile(join(ws, ".nexus", "calendar.json"), JSON.stringify({ schemaVersion: 1, events: [good, { id: "evt_01KAR5Y3S2M8Q4K7Y2C9X5V6E2", title: "Nowhere", start: { dateTime: "2026-12-06T10:00:00.000Z", timeZone: "Mars/Olympus" } }] }, null, 2) + "\n");
  const problems = page.getByRole("region", { name: "Nexus will not change the calendar until its file is fixed" });
  await expect(problems).toContainText('evt_01KAR5Y3S2M8Q4K7Y2C9X5V6E2: Nexus does not recognise the time zone "Mars/Olympus" in its start.');
  await expect(page.getByRole("button", { name: "Add event", exact: true })).toBeDisabled();
  await expect(day(page, "2026-12-05").getByRole("button", { name: /Judging call with Hein/ })).toBeVisible();
  await day(page, "2026-12-05").getByRole("button", { name: /Judging call with Hein/ }).click();
  await expect(page.getByRole("button", { name: "Edit event" })).toBeDisabled();
  // Fixed outside Nexus: writes are offered again.
  await writeFile(join(ws, ".nexus", "calendar.json"), JSON.stringify({ schemaVersion: 1, events: [good] }, null, 2) + "\n");
  await expect(problems).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Add event", exact: true })).toBeEnabled();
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
