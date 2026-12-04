// The search dialog's lists and keys (wireframe features, Requirements 3.3 to 3.6).
import { describe, expect, it } from "vitest";
import type { SearchAllView } from "@nexus/schema";
import { isPaletteShortcut, matchingPages, moveActive, paletteGroups } from "./palette";

const results: SearchAllView = {
  issues: [{ key: "NEX-1", title: "Build calendar view", status: "in_progress", projectKey: "NEX", snippet: "" }],
  notes: [
    { path: "meetings/2026-11-24 kickoff.md", headingSlug: "actions", headingText: "Actions", headingPath: ["Kickoff, 24 November 2026", "Actions"], snippet: "", score: 3, terms: ["calendar"] },
    { path: "plans/loose.md", headingSlug: null, headingText: null, headingPath: [], snippet: "", score: 1, terms: ["calendar"] },
  ],
};

describe("the pages", () => {
  it("offers every section, Settings and Workspace before any typing", () => {
    expect(matchingPages("", true).map((p) => p.label)).toEqual(["Home", "Chat", "Agents", "Capabilities", "Scheduled jobs", "Artefacts", "Messaging", "Notes", "Graph", "Projects", "Calendar", "Timetable", "Notifications", "Keys", "Settings", "Workspace"]);
  });
  it("offers only Home (its welcome, DEC-145), Keys, Settings and Workspace while no workspace is open", () => {
    expect(matchingPages("", false).map((p) => p.to)).toEqual(["/", "/keys", "/settings", "/workspace"]);
  });
  it("filters by name, ignoring case", () => {
    expect(matchingPages("CAL", true).map((p) => p.label)).toEqual(["Calendar"]);
    expect(matchingPages("o", true).map((p) => p.label)).toEqual(["Home", "Scheduled jobs", "Notes", "Projects", "Notifications", "Workspace"]);
    expect(matchingPages("artifacts", true).map((p) => p.label)).toEqual(["Artefacts"]);
  });
});

describe("the groups", () => {
  it("lists only pages before any typing, even with results at hand", () => {
    expect(paletteGroups("  ", results, true).map((g) => g.label)).toEqual(["Pages"]);
  });
  it("lists pages, issues and notes in that order, leaving out empty groups", () => {
    const groups = paletteGroups("calendar", results, true);
    expect(groups.map((g) => g.label)).toEqual(["Pages", "Issues", "Notes"]);
    expect(groups[1]!.options[0]).toMatchObject({ label: "NEX-1 Build calendar view", hint: "In progress", to: "/issues/NEX-1" });
    expect(groups[2]!.options.map((o) => [o.label, o.to])).toEqual([
      ["Kickoff, 24 November 2026 › Actions", "/notes?path=meetings%2F2026-11-24%20kickoff.md&heading=actions"],
      ["loose", "/notes?path=plans%2Floose.md"],
    ]);
    expect(paletteGroups("judge", { issues: [], notes: [] }, true)).toEqual([]);
  });
  it("gives every option its own id", () => {
    const ids = paletteGroups("o", results, true).flatMap((g) => g.options.map((o) => o.id));
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe("keys", () => {
  it("moves through the options and wraps at both ends", () => {
    expect(moveActive(0, 3, 1)).toBe(1);
    expect(moveActive(2, 3, 1)).toBe(0);
    expect(moveActive(0, 3, -1)).toBe(2);
    expect(moveActive(-1, 3, 1)).toBe(0);
    expect(moveActive(-1, 3, -1)).toBe(2);
    expect(moveActive(0, 0, 1)).toBe(-1);
  });
  it("opens on Ctrl+K and Cmd+K only", () => {
    const key = (k: string, mods: Partial<KeyboardEvent> = {}) => isPaletteShortcut({ key: k, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, ...mods });
    expect(key("k", { ctrlKey: true })).toBe(true);
    expect(key("K", { ctrlKey: true })).toBe(true);
    expect(key("k", { metaKey: true })).toBe(true);
    expect(key("k")).toBe(false);
    expect(key("k", { ctrlKey: true, shiftKey: true })).toBe(false);
    expect(key("j", { ctrlKey: true })).toBe(false);
  });
});

describe("the actions (nexus-refresh)", () => {
  it("are offered only once something is typed, by any of their words", async () => {
    const { matchingActions } = await import("./palette");
    expect(matchingActions("", true)).toEqual([]);
    expect(matchingActions("new", true).map((a) => a.label)).toEqual(["Add note", "Add issue", "Add event", "Add chat", "Add a class to the timetable"]);
    expect(matchingActions("dark", true).map((a) => a.to)).toEqual(["action:theme"]);
    expect(matchingActions("new", false).map((a) => a.label)).toEqual([]);
    expect(matchingActions("check keys", false).map((a) => a.label)).toEqual(["Check all keys"]);
    expect(matchingActions("keys", true).map((a) => a.label)).toEqual(["Check all keys"]);
    expect(matchingActions("today", true).map((a) => a.to)).toEqual(["/notes?daily=1"]);
    expect(matchingActions("today", false)).toEqual([]);
    expect(matchingActions("shortcuts", false).map((a) => a.to)).toEqual(["action:shortcuts"]);
  });
});
