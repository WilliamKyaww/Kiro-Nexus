// A fictional student week for the timetable (nexus-refresh, DEC-049): five modules, classes and
// personal blocks for "me", and a few entries for Hein, so the person switcher has something to
// show. Every name, code and place is invented.
import type { TimetableFile, TimetableKind, Hue } from "@nexus/schema";
import { newId } from "../workspace/service";

type Row = [weekday: number, start: string, end: string, title: string, kind: TimetableKind, module: string | null, location: string | null, hue?: Hue, owner?: string];

const MODULES: Array<[code: string, name: string, hue: Hue]> = [
  ["NX101", "Interaction Design", "rose"],
  ["NX204", "Distributed Systems", "teal"],
  ["NX230", "Cloud Platforms", "sky"],
  ["NX310", "Algorithms", "iris"],
  ["NX315", "Formal Methods", "violet"],
];

const ROWS: Row[] = [
  [1, "09:15", "10:45", "Algorithms lecture", "lecture", "NX310", "Harbour Hall"],
  [1, "14:00", "16:00", "Cloud Platforms lecture", "lecture", "NX230", "Lecture Theatre B"],
  [2, "10:00", "11:00", "Distributed Systems lecture", "lecture", "NX204", "Harbour Hall"],
  [2, "11:30", "13:00", "Interaction Design workshop", "workshop", "NX101", "Design Studio 2"],
  [2, "18:00", "19:30", "Gym", "wellbeing", null, "Sports Centre", "green"],
  [3, "10:00", "12:00", "Cloud Platforms lab", "lab", "NX230", "Lab 3"],
  [3, "10:30", "11:30", "Formal Methods seminar", "seminar", "NX315", "Room 2.14"],
  [3, "19:00", "21:00", "Board games society", "social", null, "Student Union", "gold"],
  [4, "09:00", "10:00", "Formal Methods lecture", "lecture", "NX315", "Harbour Hall"],
  [4, "13:30", "15:30", "Distributed Systems lab", "lab", "NX204", "Lab 1"],
  [4, "16:30", "17:00", "Dentist", "life_admin", null, "Quayside Dental", "slate"],
  [4, "18:00", "19:00", "Gym", "wellbeing", null, "Sports Centre", "green"],
  [5, "11:00", "12:00", "Interaction Design seminar", "seminar", "NX101", "Room 1.08"],
  [5, "14:15", "15:00", "Algorithms tutorial", "tutorial", "NX310", "Room 3.02"],
  [5, "16:00", "16:30", "Hackathon stand-up", "work", null, "Online", "iris"],
  [6, "10:00", "12:30", "Personal project: Nexus", "work", null, "Home", "rose"],
  [6, "13:00", "14:00", "Grocery run", "life_admin", null, null, "slate"],
  [7, "09:00", "10:00", "Long run", "wellbeing", null, "Riverside path", "green"],
  [7, "18:00", "18:30", "Plan the week", "life_admin", null, null, "slate"],
  [1, "10:00", "11:00", "Distributed Systems lecture", "lecture", "NX204", "Harbour Hall", undefined, "Hein"],
  [3, "17:00", "21:00", "Café shift", "work", null, "Harbour Café", "gold", "Hein"],
  [5, "10:00", "12:00", "Cloud Platforms lab", "lab", "NX230", "Lab 3", undefined, "Hein"],
];

export function sampleTimetable(at = new Date().toISOString()): TimetableFile {
  const modules = MODULES.map(([code, name, hue]) => ({ id: newId("mod"), code, name, hue }));
  const byCode = new Map(modules.map((m) => [m.code, m.id]));
  const entries = ROWS.map(([weekday, start, end, title, kind, module, location, hue, owner]) => ({
    id: newId("tte"), title, kind, moduleId: module ? byCode.get(module)! : null, owner: owner ?? "me", weekday, start, end,
    location, notes: null, from: null, until: null, hue: hue ?? null, revision: 0, createdAt: at, updatedAt: at,
  }));
  return { schemaVersion: 1, modules, entries };
}
