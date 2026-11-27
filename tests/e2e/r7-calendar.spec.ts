// R7 repairs, stream C: the event form saves only what the user changed (R7-6), a stale form
// cannot undo an edit made outside Nexus (R7-7), and events show on every day they cover, in
// time order (R7-15). AI is off throughout; every workspace is a disposable copy of the
// fictional sample with a hand-written calendar file.
import { cp, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { apiSession, launchUrl, startService, tempDir, type Service } from "./support";

test.use({ timezoneId: "Europe/London" });
let base: string;
let svc: Service | null = null;
test.beforeEach(async () => { base = await tempDir("nexus-r7-cal-"); });
test.afterEach(async () => { await svc?.stop(); svc = null; await rm(base, { recursive: true, force: true }).catch(() => undefined); });

const VENUE = "evt_01KAR5Y3S0M8Q4K7Y2C9X5V6B1";
const CABLES = "evt_01KAR5Y3S2M8Q4K7Y2C9X5V6E7";
const WORKSHOP = "evt_01KAR5Y3S2M8Q4K7Y2C9X5V6E8";
const SEASON = "evt_01KAR5Y3S2M8Q4K7Y2C9X5V6E9";
const go = (page: Page, path: string) => page.goto(`http://127.0.0.1:${svc!.port}${path}`);
const day = (page: Page, date: string) => page.locator(`li.day[data-date="${date}"]`);
const file = (ws: string) => join(ws, ".nexus", "calendar.json");
const onDisk = async (ws: string) => JSON.parse(await readFile(file(ws), "utf8")) as { events: Array<Record<string, unknown>> };
/** Writes the calendar file as another tool would: as given, with no revision change. */
const handWrite = (ws: string, events: unknown[]) => writeFile(file(ws), JSON.stringify({ schemaVersion: 1, events }, null, 2) + "\n");
async function workspaceWithEvents(ws: string, events: unknown[]) {
  await cp(join(process.cwd(), "samples", "meeting-workspace"), ws, { recursive: true });
  await handWrite(ws, events);
}
async function openEditor(page: Page, date: string, name: RegExp) {
  const entry = day(page, date).getByRole("button", { name });
  await expect(entry).toBeVisible();
  // After a save the entry's details stay open, and a second click would close them.
  if ((await entry.getAttribute("aria-expanded")) !== "true") await entry.click();
  await day(page, date).getByRole("button", { name: "Edit event" }).click();
  return page.getByRole("dialog", { name: "Edit event" });
}

test("R7-6: renaming a hand-written event keeps its exact start, end and zones", async ({ page }) => {
  const ws = join(base, "ws");
  // The reviewer's event: London, 1 December 18:00:43 to 3 December 20:00:19 (UTC; GMT in December).
  const venue = { id: VENUE, title: "  Venue access  ", start: { dateTime: "2026-12-01T18:00:43Z", timeZone: "Europe/London" }, end: { dateTime: "2026-12-03T20:00:19Z", timeZone: "Europe/London" } };
  await workspaceWithEvents(ws, [venue]);
  svc = await startService(join(base, "profile"), ws);
  await page.goto(await launchUrl(svc));
  await expect(page.getByRole("heading", { name: "What do you need?" })).toBeVisible();
  await go(page, "/calendar?view=month&month=2026-12");

  const edit = await openEditor(page, "2026-12-01", /Venue access/);
  await expect(edit.getByLabel("Title", { exact: true })).toHaveValue("Venue access");
  await edit.getByLabel("Title", { exact: true }).fill("Venue booked");
  await edit.getByRole("button", { name: "Save event" }).click();
  await expect(edit).toHaveCount(0);

  const [saved] = (await onDisk(ws)).events;
  expect(saved).toMatchObject({ id: VENUE, title: "Venue booked", revision: 1 });
  expect(saved!.start).toEqual(venue.start);
  expect(saved!.end).toEqual(venue.end);
  expect("reminder" in saved!).toBe(false); // untouched, so not written
});

test("R7-7: a form opened before an outside edit saves only its own change, and refuses one made to the same field", async ({ page }) => {
  const ws = join(base, "ws");
  const cables = { id: CABLES, title: "Bring cables", start: { date: "2026-12-07" }, revision: 1 };
  await workspaceWithEvents(ws, [cables]);
  svc = await startService(join(base, "profile"), ws);
  const api = await apiSession(svc);
  await page.goto(await launchUrl(svc));
  await expect(page.getByRole("heading", { name: "What do you need?" })).toBeVisible();
  await go(page, "/calendar?view=month&month=2026-12");

  // The form opens, then a text editor turns the reminder off without changing the revision.
  let edit = await openEditor(page, "2026-12-07", /Bring cables/);
  await edit.getByLabel("Title", { exact: true }).fill("Bring the cables");
  await handWrite(ws, [{ ...cables, reminder: false }]);
  await expect.poll(async () => (await api("GET", `/events/${CABLES}`)).body.reminder).toBe(false);
  await edit.getByRole("button", { name: "Save event" }).click();
  await expect(edit).toHaveCount(0);
  expect((await onDisk(ws)).events[0]).toMatchObject({ title: "Bring the cables", reminder: false, revision: 2 });

  // Another form opens; outside, the title changes at the same revision. Saving a new title is
  // refused with theirs shown, and the file keeps theirs until the user chooses.
  edit = await openEditor(page, "2026-12-07", /Bring the cables/);
  await edit.getByLabel("Title", { exact: true }).fill("Pack the cables");
  const current = (await onDisk(ws)).events[0]!;
  await handWrite(ws, [{ ...current, title: "Bring the long cables" }]);
  await expect.poll(async () => (await api("GET", `/events/${CABLES}`)).body.title).toBe("Bring the long cables");
  await edit.getByRole("button", { name: "Save event" }).click();
  await expect(edit.getByRole("alert")).toContainText("Someone else changed this event since you opened it. Theirs: Bring the long cables, All day, Mon 7 Dec 2026, with no reminder. Yours is not saved.");
  expect((await onDisk(ws)).events[0]).toMatchObject({ title: "Bring the long cables", revision: 2 });
  await edit.getByRole("button", { name: "Keep mine" }).click();
  await expect(edit).toHaveCount(0);
  expect((await onDisk(ws)).events[0]).toMatchObject({ title: "Pack the cables", reminder: false, start: { date: "2026-12-07" }, revision: 3 });
});

test("R7-15: a long event shows in every month it covers, and the agenda lists each day of a multi-day event", async ({ page }) => {
  const NOW = "2026-12-02T08:00:00.000Z";
  const ws = join(base, "ws");
  await workspaceWithEvents(ws, [
    { id: SEASON, title: "Festival season", start: { date: "2025-01-01" }, end: { date: "2027-01-03" } },
    { id: WORKSHOP, title: "Workshop", start: { date: "2026-12-03" }, end: { date: "2026-12-05" } },
  ]);
  svc = await startService(join(base, "profile"), ws, [], { NEXUS_TEST_CLOCK: NOW });
  await page.clock.setFixedTime(new Date(NOW));
  await page.goto(await launchUrl(svc));
  await expect(page.getByRole("heading", { name: "What do you need?" })).toBeVisible();

  await go(page, "/calendar?view=month&month=2026-12");
  for (const d of ["2026-12-01", "2026-12-15", "2026-12-31"]) await expect(day(page, d).getByRole("button", { name: /Festival season/ })).toBeVisible();
  await go(page, "/calendar?view=month&month=2027-01");
  await expect(day(page, "2027-01-03").getByRole("button", { name: /Festival season/ })).toBeVisible();
  await expect(day(page, "2027-01-04").getByRole("button", { name: /Festival season/ })).toHaveCount(0);

  await go(page, "/calendar?view=agenda");
  const agendaDay = (d: string) => page.locator(`ol.agenda li.agenda-day[data-date="${d}"]`);
  await expect(agendaDay("2026-12-03").getByRole("button", { name: /Workshop/ })).toBeVisible();
  await expect(agendaDay("2026-12-03")).toContainText("Until Sat 5 Dec 2026");
  await expect(agendaDay("2026-12-04").getByRole("button", { name: /Workshop/ })).toBeVisible();
  await expect(agendaDay("2026-12-04")).toContainText("Continues, day 2 of 3");
  await expect(agendaDay("2026-12-05")).toContainText("Continues, day 3 of 3");
  await expect(agendaDay("2026-12-06").getByRole("button", { name: /Workshop/ })).toHaveCount(0);
  // The season began long before today: today is one of its days.
  await expect(agendaDay("2026-12-02")).toContainText(/Continues, day \d+ of \d+/);
});
