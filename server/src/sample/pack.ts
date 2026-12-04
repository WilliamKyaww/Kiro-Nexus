// The sample data (Will, 4 December 2026, DEC-145): one fictional term for a student who is also
// building an app at a hackathon with three friends. It shows what Nexus does with everything
// linked: notes that link to each other and mention issues, boards whose issues link back to the
// notes, calendar events tied to the boards and notes, and a timetable with modules, a term, a type
// of its own and a class that runs in odd weeks only.
//
// Every name, place and date is invented, and every date is counted from today in the
// workspace's time zone, so the sample never looks out of date. Nexus wrote every word here; the
// shape follows the repository's own making-of sample (DEC-035), with fictional people.
import {
  addDays, kindForCategory, weekdayOf, zonedTimeToUtc,
  type Hue, type Issue, type IssueCheck, type IssuePriority, type IssueStatus, type NoteLink, type Project, type StoredEvent,
  type TimetableEntry, type TimetableKind, type TimetableModule, type TimetableTerm, type TimetableType,
} from "@nexus/schema";
import { randomUUID } from "node:crypto";
import { newId } from "../workspace/service";

export interface PackContext {
  /** Today in the workspace's zone (YYYY-MM-DD), and the zone. */
  today: string;
  zone: string;
  /** When the records are made (UTC ISO). */
  at: string;
  /** Free project keys for the three boards. */
  keys: { hack: string; course: string; life: string };
  /** The notes' folder, which does not exist yet. */
  folder: string;
  /** Module codes already in the timetable, in lower case: a sample code that is taken gets "-S". */
  moduleCodes: ReadonlySet<string>;
  /** Whether to add the sample term: only when the workspace has no term of its own. */
  addTerm: boolean;
  /** The workspace's own "Hackathon" type, used instead of adding one, or null. */
  hackathonType: TimetableType | null;
}

export interface SamplePack {
  projects: Project[];
  issues: Issue[];
  events: StoredEvent[];
  modules: TimetableModule[];
  entries: TimetableEntry[];
  types: TimetableType[];
  terms: TimetableTerm[];
  notes: Array<{ path: string; content: string }>;
}

export const SAMPLE_LABEL = "Sample";
export const SAMPLE_FOLDER = "Sample data";

const longDate = (date: string) => new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(`${date}T12:00:00Z`));

interface IssueRow {
  title: string; status: IssueStatus; priority: IssuePriority; due: number | null; assignee: string | null; label: string;
  description: string; links?: Array<[note: string, heading: string | null]>; checklist?: Array<[text: string, done: boolean]>;
}

export function buildSamplePack(ctx: PackContext): SamplePack {
  const { today, zone, at, keys, folder } = ctx;
  const day = (n: number) => addDays(today, n);
  const when = (n: number) => longDate(day(n));
  const note = (name: string) => `${folder}/${name}.md`;
  const P = { brief: note("Hackathon/Project brief"), demo: note("Hackathon/Demo script"), submit: note("Hackathon/Submission checklist"),
    decisions: note("Hackathon/Decisions"), kickoff: note("Meetings/Hackathon kickoff"), review: note("Meetings/Design review"), sync: note("Meetings/Team sync"),
    raft: note("Coursework/Raft lab notes"), study: note("Coursework/Usability study plan"), formal: note("Coursework/Formal Methods revision"),
    dp: note("Coursework/Dynamic programming"), reading: note("Reading list"), glossary: note("Glossary"), start: note("Start here") };
  const H = keys.hack, C = keys.course, L = keys.life;

  // ---------- Boards and issues ----------
  const board = (key: string, name: string): Project => ({ id: newId("prj"), key, name, nextIssueNumber: 1, createdAt: at, updatedAt: at, revision: 1 });
  const hack = board(H, "Harbour Lights hackathon (sample)");
  const course = board(C, "Coursework (sample)");
  const life = board(L, "Life admin (sample)");
  const slug = (heading: string) => heading.toLowerCase().replace(/[^a-z0-9 -]/g, "").trim().replace(/ +/g, "-");
  const rows: Array<[Project, IssueRow[]]> = [
    [hack, [
      { title: "Set up the repository and CI", status: "done", priority: "medium", due: -8, assignee: "Sam", label: "setup",
        description: "One repository for the app and the API, with tests on every push." },
      { title: "Pick the colour palette and type", status: "done", priority: "low", due: -5, assignee: "Priya", label: "design",
        description: "Harbour blue for departures, amber for delays and red only for a cancelled sailing.", links: [[P.review, "Decisions"]] },
      { title: "Offline cache for the departures", status: "in_progress", priority: "high", due: 2, assignee: "Sam", label: "app",
        description: "Keep the last timetable for every pier, so the app still answers with no signal on the water.", links: [[P.brief, "Goals"]],
        checklist: [["Store the timetable per pier", true], ["Read it when there is no signal", false], ["Refresh when the signal comes back", false]] },
      { title: "Handle cancelled sailings from the ferry API", status: "todo", priority: "medium", due: 4, assignee: "Sam", label: "app",
        description: "The API marks a cancelled sailing with a status of X. Show it struck through, with the next sailing beside it." },
      { title: "Accessibility pass on the departures board", status: "in_progress", priority: "high", due: 3, assignee: "Jo", label: "accessibility",
        description: "From the design review: a keyboard and screen reader check before the demo.", links: [[P.review, "Actions"]],
        checklist: [["Keyboard order", true], ["Screen reader names", false], ["Colour contrast", false]] },
      { title: "Fix the map jumping on small screens", status: "todo", priority: "medium", due: -1, assignee: null, label: "bug",
        description: "When the keyboard opens on a phone the map jumps to the top. Found in the design review.", links: [[P.review, "Actions"]] },
      { title: "Write the demo script", status: "in_progress", priority: "high", due: 1, assignee: "Priya", label: "demo",
        description: "Three minutes, one story: a commuter on a pier with no signal.", links: [[P.demo, null]],
        checklist: [["Opening line", true], ["The offline moment", false], ["Close on the cancelled sailing", false]] },
      { title: "Record the demo video", status: "todo", priority: "urgent", due: 4, assignee: null, label: "demo",
        description: "Record after the rehearsal. Under three minutes, with captions.", links: [[P.demo, "Recording"]] },
      { title: "Submit on the hackathon site", status: "todo", priority: "urgent", due: 5, assignee: null, label: "demo",
        description: "Everything on the submission checklist, before 22:00.", links: [[P.submit, null]],
        checklist: [["Video link", false], ["Write-up", false], ["Three screenshots", false], ["Team names", true]] },
    ]],
    [course, [
      { title: "Algorithms: problem sheet 4", status: "done", priority: "low", due: -4, assignee: null, label: "NX310", description: "Greedy algorithms. Handed in." },
      { title: "Cloud Platforms: deploy the lab 4 service", status: "done", priority: "medium", due: -2, assignee: null, label: "NX230", description: "Deployed and the health check passes." },
      { title: "Algorithms: problem sheet 5", status: "todo", priority: "medium", due: 0, assignee: null, label: "NX310",
        description: "Dynamic programming, questions 1 to 6. Question 4 is the knapsack one.", links: [[P.dp, null]] },
      { title: "Distributed Systems: Raft lab report", status: "in_progress", priority: "high", due: 8, assignee: null, label: "NX204",
        description: "2,000 words on leader election and log replication, with the test results.", links: [[P.raft, null]],
        checklist: [["Run the partition tests", true], ["Write up leader election", false], ["Write up log replication", false], ["Check the references", false]] },
      { title: "Interaction Design: usability study plan", status: "todo", priority: "high", due: 6, assignee: null, label: "NX101",
        description: "Plan five sessions with the Harbour Lights prototype.", links: [[P.study, null]] },
      { title: "Formal Methods: revise for the class test", status: "todo", priority: "medium", due: 12, assignee: null, label: "NX315",
        description: "Invariants and pre- and postconditions.", links: [[P.formal, null]] },
    ]],
    [life, [
      { title: "Renew the railcard", status: "todo", priority: "medium", due: 0, assignee: null, label: "admin", description: "It runs out at the end of the week." },
      { title: "Pay the phone bill", status: "todo", priority: "low", due: 7, assignee: null, label: "admin", description: "" },
      { title: "Book a dentist check-up", status: "done", priority: "low", due: -3, assignee: null, label: "health", description: "Booked at Quayside Dental." },
      { title: "Plan the weekend walk", status: "todo", priority: "low", due: null, assignee: null, label: "weekend", description: "The coast path from the lighthouse, if the weather holds." },
    ]],
  ];
  const projects: Project[] = [];
  const issues: Issue[] = [];
  for (const [project, list] of rows) {
    list.forEach((r, i) => {
      const checklist: IssueCheck[] = (r.checklist ?? []).map(([text, done]) => ({ id: randomUUID(), text, done }));
      const noteLinks: NoteLink[] = (r.links ?? []).map(([notePath, heading]) => ({ notePath, headingSlug: heading ? slug(heading) : null, headingText: heading }));
      issues.push({
        id: newId("iss"), key: `${project.key}-${i + 1}`, projectId: project.id, title: r.title, description: r.description, status: r.status, priority: r.priority,
        ...(r.assignee ? { assignee: r.assignee } : {}), due: r.due === null ? null : { date: day(r.due) },
        labels: [SAMPLE_LABEL, r.label], ...(checklist.length ? { checklist } : {}),
        rank: String(i + 1).padStart(8, "0"), noteLinks, createdAt: at, updatedAt: at, revision: 1,
      });
    });
    projects.push({ ...project, nextIssueNumber: list.length + 1 });
  }
  const issue = (key: string) => issues.find((i) => i.key === key)!;

  // ---------- Calendar ----------
  const timed = (n: number, time: string) => ({ dateTime: zonedTimeToUtc(day(n), time, zone).toISOString(), timeZone: zone });
  const mark = (text: string) => `${text} This event is sample data.`;
  const event = (fields: Omit<StoredEvent, "id" | "createdAt" | "updatedAt" | "revision">): StoredEvent => ({ id: newId("evt"), ...fields, createdAt: at, updatedAt: at, revision: 1 });
  const events: StoredEvent[] = [
    event({ title: "Hackathon kickoff", start: timed(-9, "18:00"), end: timed(-9, "19:00"), reminder: false, notePath: P.kickoff, category: "meeting", projectId: hack.id,
      location: "Makerspace, Harbour Hall", description: mark("The four of us chose the idea and split the work.") }),
    event({ title: "Design review", start: timed(-3, "17:00"), end: timed(-3, "17:45"), reminder: false, notePath: P.review, category: "meeting", projectId: hack.id,
      location: "Online", description: mark("Walk through the departures board and the map.") }),
    event({ title: "Team sync", start: timed(-7, "18:00"), end: timed(-7, "18:30"), reminder: true, notePath: P.sync, category: "meeting", projectId: hack.id,
      location: "Online", description: mark("Every week until the hackathon closes: what is done, what is blocked, what is next."), repeatCount: 3 }),
    event({ title: "Demo rehearsal", start: timed(3, "16:00"), end: timed(3, "17:00"), reminder: true, notePath: P.demo, category: "meeting", projectId: hack.id,
      location: "Design Studio 2", description: mark("Run the demo script twice, with a timer.") }),
    event({ title: "Hackathon submission closes", start: timed(5, "22:00"), reminder: true, notePath: P.submit, category: "milestone", projectId: hack.id,
      issueId: issue(`${H}-9`).id, description: mark("Submit before 22:00. Nothing can change afterwards.") }),
    event({ title: "Focus: problem sheet 5", start: timed(0, "19:00"), end: timed(0, "20:30"), reminder: false, notePath: P.dp, category: "focus", projectId: course.id,
      issueId: issue(`${C}-3`).id, location: "Library, quiet floor", description: mark("Questions 1 to 6.") }),
    event({ title: "Careers fair", start: { date: day(2) }, reminder: false, category: "other", location: "Student Union", description: mark("Bring a printed CV.") }),
    event({ title: "Usability study sessions", start: timed(6, "13:00"), end: timed(6, "16:00"), reminder: true, notePath: P.study, category: "focus", projectId: course.id,
      issueId: issue(`${C}-5`).id, location: "Design Studio 2", description: mark("Five sessions of half an hour with the prototype.") }),
    event({ title: "Raft lab report due", start: { date: day(8) }, reminder: true, notePath: P.raft, category: "milestone", projectId: course.id,
      issueId: issue(`${C}-4`).id, description: mark("Hand in before midnight.") }),
    event({ title: "Formal Methods class test", start: timed(12, "10:00"), end: timed(12, "11:00"), reminder: true, notePath: P.formal, category: "milestone", projectId: course.id,
      issueId: issue(`${C}-6`).id, location: "Harbour Hall", description: mark("Closed book. Invariants and contracts.") }),
  ];

  // ---------- Timetable ----------
  const code = (c: string) => (ctx.moduleCodes.has(c.toLowerCase()) ? `${c}-S` : c);
  const moduleRows: Array<[string, string, Hue]> = [
    ["NX101", "Interaction Design", "rose"], ["NX204", "Distributed Systems", "teal"], ["NX230", "Cloud Platforms", "sky"],
    ["NX310", "Algorithms", "iris"], ["NX315", "Formal Methods", "violet"],
  ];
  const modules: TimetableModule[] = moduleRows.map(([c, name, hue]) => ({ id: newId("mod"), code: code(c), name, hue }));
  const byCode = new Map(moduleRows.map(([c], i) => [c, modules[i]!.id]));
  const types: TimetableType[] = ctx.hackathonType ? [] : [{ id: newId("typ"), label: "Hackathon", hue: "rose", category: "extracurricular" }];
  const hackType = ctx.hackathonType ?? types[0]!;
  // Week 1 began nine weeks before this one, so this is Week 10, with a three-week break after
  // week 12 and four weeks after it (Will's own term in Temporal has the same shape).
  const monday = addDays(today, 1 - weekdayOf(today));
  const termStart = addDays(monday, -63);
  const terms: TimetableTerm[] = ctx.addTerm ? [{
    id: newId("trm"), name: "Semester 1 (sample)", start: termStart, end: addDays(termStart, 130), breakStart: addDays(termStart, 84), breakEnd: addDays(termStart, 104),
  }] : [];
  type Row = [weekday: number, start: string, end: string, title: string, kind: TimetableKind, module: string | null, location: string | null, extra?: Partial<TimetableEntry>];
  const odd = Array.from({ length: 8 }, (_, i) => i * 2 + 1);
  const ttRows: Row[] = [
    [1, "09:15", "10:45", "Algorithms lecture", "lecture", "NX310", "Harbour Hall"],
    [1, "14:00", "16:00", "Cloud Platforms lecture", "lecture", "NX230", "Lecture Theatre B"],
    [2, "10:00", "11:00", "Distributed Systems lecture", "lecture", "NX204", "Harbour Hall"],
    [2, "11:30", "13:00", "Interaction Design workshop", "workshop", "NX101", "Design Studio 2"],
    [2, "18:00", "19:30", "Gym", "wellbeing", null, "Sports Centre", { hue: "green" }],
    [3, "10:00", "12:00", "Cloud Platforms lab", "lab", "NX230", "Lab 3", { notes: "Bring the lab 4 worksheet." }],
    [3, "13:00", "14:00", "Formal Methods seminar", "seminar", "NX315", "Room 2.14", { weeks: odd, notes: "Odd teaching weeks only." }],
    [3, "19:00", "21:00", "Board games society", "social", null, "Student Union", { hue: "gold" }],
    [4, "09:00", "10:00", "Formal Methods lecture", "lecture", "NX315", "Harbour Hall"],
    [4, "13:30", "15:30", "Distributed Systems lab", "lab", "NX204", "Lab 1"],
    [4, "18:00", "19:00", "Gym", "wellbeing", null, "Sports Centre", { hue: "green" }],
    [5, "11:00", "12:00", "Interaction Design seminar", "seminar", "NX101", "Room 1.08"],
    [5, "14:15", "15:00", "Algorithms tutorial", "tutorial", "NX310", "Room 3.02"],
    [5, "16:00", "16:30", "Hackathon stand-up", "extracurricular", null, "Online", { typeId: hackType.id }],
    [6, "10:00", "12:30", "Hack session: Harbour Lights", "extracurricular", null, "Makerspace", { typeId: hackType.id }],
    [6, "13:00", "14:00", "Grocery run", "life_admin", null, null],
    [7, "09:00", "10:00", "Long run", "wellbeing", null, "Riverside path", { hue: "green" }],
    [7, "18:00", "18:30", "Plan the week", "life_admin", null, null],
    [1, "10:00", "11:00", "Distributed Systems lecture", "lecture", "NX204", "Harbour Hall", { owner: "Priya" }],
    [3, "17:00", "21:00", "Café shift", "work", null, "Harbour Café", { owner: "Priya", hue: "gold" }],
    [5, "10:00", "12:00", "Cloud Platforms lab", "lab", "NX230", "Lab 3", { owner: "Priya" }],
  ];
  const entries: TimetableEntry[] = ttRows.map(([weekday, start, end, title, kind, mod, location, extra]) => ({
    id: newId("tte"), title, kind: extra?.typeId ? kindForCategory(hackType.category) : kind, moduleId: mod ? byCode.get(mod)! : null, owner: "me", weekday, start, end, location, notes: null,
    from: null, until: null, hue: null, revision: 0, createdAt: at, updatedAt: at, ...extra,
  }));

  // ---------- Notes ----------
  const notes: Array<{ path: string; content: string }> = [
    { path: P.start, content: `# Start here

This is Nexus's **sample data**: one fictional term for a student who is also building an app at a hackathon with three friends. Everything in it is made up. It lives in this folder, on the three boards marked (sample), in the calendar and in the timetable. **Settings → Sample data** removes all of it at once and leaves your own notes, boards and events as they are.

## What is here

- **The hackathon.** The [[Project brief]] for Harbour Lights, a ferry departures app, then the [[Hackathon kickoff]], the [[Design review]] and the weekly [[Team sync]]. The [[Demo script]] and the [[Submission checklist]] lead up to the deadline on ${when(5)}. Its board is ${H}.
- **Coursework.** The [[Raft lab notes]] for Distributed Systems, the [[Usability study plan]] for Interaction Design, [[Formal Methods revision]] and [[Dynamic programming]] for Algorithms. Its board is ${C}.
- **Life admin.** A small board, ${L}, for the things that are easy to forget.
- **For reference.** The [[Reading list]], the [[Glossary]] and the team's [[Decisions]].

## Things to try

1. **Home** shows today's classes, the tasks due today and what is coming up.
2. **Graph** shows how these notes and issues link to each other.
3. **Projects**, then the ${H} board: drag a card to another column, then press Ctrl+Z.
4. **Calendar** in Week view: the team sync repeats every week.
5. **Timetable**: the header says which teaching week it is, and the Formal Methods seminar runs in odd weeks only.
6. Press **Ctrl+K** and type "raft".
7. With an AI key, ask in **Chat**: "What is due this week?" or "Which actions from the design review have no issue yet?"

The Agents, Scheduled jobs and Capabilities pages each have an **Add examples** button too.
` },
    { path: P.brief, content: `# Project brief

#hackathon

**Harbour Lights** shows the next ferries from every pier in the harbour, keeps working with no signal, and says at once when a sailing is cancelled. We are building it for the City Makers hackathon, which closes on ${when(5)} at 22:00.

## The team

| Who | Does |
| --- | --- |
| Me | The front end and the demo |
| Priya | Design and the write-up |
| Sam | The ferry times API and the offline cache |
| Jo | Accessibility and testing |

## Goals

- The next three departures from the nearest pier, in under a second.
- Still useful with no signal on the water (${H}-3).
- A departures board that works with a keyboard and a screen reader (${H}-5).

## Out of scope

- Buying tickets.
- Journeys with more than one ferry.

The [[Decisions]] say why, and the [[Demo script]] how we will show it.
` },
    { path: P.decisions, content: `# Decisions

#hackathon

## 1. Offline first

The piers have almost no signal, so the app keeps the last timetable for every pier and shows when it was updated. Agreed at the [[Hackathon kickoff]]. Tracked as ${H}-3.

## 2. No tickets

Buying tickets needs the ferry company's payment system, which we cannot reach in a weekend. Out of scope (see the [[Project brief]]).

## 3. Red means cancelled

Red is kept for a cancelled sailing only, so it always means the same thing. From the [[Design review]] (${H}-2).
` },
    { path: P.kickoff, content: `# Hackathon kickoff

#meeting #hackathon

${when(-9)}, 18:00 at the Makerspace. Me, Priya, Sam and Jo.

## Notes

- Three ideas: a lost property board, a study room finder and a ferry departures app. The ferry app won, because two of us take the ferry every day.
- The piers have no signal, so it has to work offline. See the [[Decisions]].
- Name: Harbour Lights.

## Actions

- [x] Sam sets up the repository and CI (${H}-1)
- [x] Priya drafts the colours and type (${H}-2)
- [ ] Sam builds the offline cache (${H}-3)
- [ ] Me: write the [[Project brief]]

Next: the [[Design review]].
` },
    { path: P.review, content: `# Design review

#meeting #hackathon

${when(-3)}, 17:00, online. Me, Priya, Sam and Jo. We walked through the departures board and the map on a phone.

## What worked

- The departures board reads well from arm's length.
- The offline banner is clear.

## Decisions

- Harbour blue for departures, amber for delays and red only for a cancelled sailing (${H}-2, [[Decisions]]).

## Actions

- [ ] Jo runs a keyboard and screen reader check on the departures board (${H}-5)
- [ ] Fix the map jumping to the top when the keyboard opens on a phone (${H}-6)
- [ ] Show a "last updated" time under the departures

Next: the [[Team sync]].
` },
    { path: P.sync, content: `# Team sync

#meeting #hackathon

Every week at 18:00 until the hackathon closes. Each of us says what is done, what is blocked and what is next.

## ${when(-7)}

- Done: the repository and CI (${H}-1).
- Blocked: the ferry API returns cancelled sailings as a status of X, with no reason (${H}-4).
- Next: the offline cache (${H}-3).

## ${when(0)}

- Done: the colours and type (${H}-2).
- In progress: the demo script (${H}-7) and the accessibility pass (${H}-5).
- Next: the [[Demo script]] rehearsal on ${when(3)}.
` },
    { path: P.demo, content: `# Demo script

#hackathon

Three minutes. One story: a commuter on a pier, with no signal, and the next ferry cancelled. Rehearsal on ${when(3)} at 16:00 (${H}-7).

## Opening

"It is 07:40, you are on Pier 3, and your phone has no signal. When is the next ferry?"

## The offline moment

Turn on flight mode. The departures are still there (${H}-3).

## The cancelled sailing

The 07:52 is struck through in red, and the 08:10 is beside it (${H}-4).

## Recording

- Record after the rehearsal, in one take if we can (${H}-8).
- Captions on, under three minutes.
- Then the [[Submission checklist]].
` },
    { path: P.submit, content: `# Submission checklist

#hackathon

Closes on ${when(5)} at 22:00 (${H}-9).

- [x] Team names on the entry
- [ ] The video, under three minutes ([[Demo script#Recording]])
- [ ] The write-up: the problem, what we built and what is next
- [ ] Three screenshots: departures, offline and a cancelled sailing
- [ ] A link to the repository
` },
    { path: P.raft, content: `---
module: NX204
due: ${day(8)}
status: drafting
---
# Raft lab notes

#coursework

For the Distributed Systems lab report (${C}-4), due on ${when(8)}. The [[Reading list]] has the paper.

## Leader election

- Every server starts as a follower. A follower that hears nothing for its election timeout becomes a candidate and asks for votes.
- A randomised timeout (150 to 300 ms) makes split votes rare.
- A candidate with votes from a majority becomes the leader for that term.

## Log replication

- The leader adds each command to its log and sends it to the followers.
- An entry is committed once a majority has stored it.
- A follower whose log disagrees is brought back in line by the leader.

## Test results

| Test | Result |
| --- | --- |
| Leader election, 5 servers | Passed |
| Partition and heal | Passed |
| Leader crash during replication | Failed once in 20 runs |

## Open questions

- Why did the crash test fail once? Look at how the new leader treats uncommitted entries.
` },
    { path: P.study, content: `# Usability study plan

#coursework

For Interaction Design (${C}-5). Five sessions with the Harbour Lights prototype on ${when(6)}, in Design Studio 2. It is the same app as the [[Project brief]], so the study helps the hackathon too.

## Questions

1. Can someone find the next ferry from their pier in under ten seconds?
2. Do people notice when the departures are out of date?
3. Is a cancelled sailing clear without reading the words?

## Tasks for each session

- [ ] Find the next ferry from Pier 3.
- [ ] Turn on flight mode and say what changed.
- [ ] Find what to do when the 07:52 is cancelled.

## What to record

Time on each task, where people hesitate, and what they say out loud.
` },
    { path: P.formal, content: `# Formal Methods revision

#coursework #revision

For the class test on ${when(12)} at 10:00 (${C}-6).

## Invariants

An invariant is true before and after every operation. For a bank account: the balance is never below zero.

## Pre- and postconditions

- A precondition is what must be true before an operation: for a withdrawal, the amount is at most the balance.
- A postcondition is what is true after it: the new balance is the old balance minus the amount.

## To practise

- [ ] Past paper 2025, question 2
- [ ] Write the contracts for a stack: push, pop and top
` },
    { path: P.dp, content: `# Dynamic programming

#coursework #revision

For Algorithms problem sheet 5 (${C}-3), due today. See the [[Glossary]] for the words.

## The idea

Solve each smaller problem once, keep its answer, and build the bigger answers from them.

## The knapsack (question 4)

\`best(i, w)\` is the most value from the first i items with weight limit w:

- without item i: \`best(i - 1, w)\`
- with item i, if it fits: \`value(i) + best(i - 1, w - weight(i))\`

Take the larger. The table has (items + 1) × (limit + 1) cells.
` },
    { path: P.reading, content: `# Reading list

#coursework

- *In Search of an Understandable Consensus Algorithm*, the Raft paper. <https://raft.github.io/> has it, with a visualisation. For the [[Raft lab notes]].
- *The Design of Everyday Things*, chapters 1 and 2, for the [[Usability study plan]].
- The Web Content Accessibility Guidelines, for ${H}-5.
` },
    { path: P.glossary, content: `# Glossary

- **Teaching week.** A week of the term, counted from week 1; the weeks of a break are not counted. The timetable's header shows it.
- **Term.** The weeks of teaching, with a break, set in Settings → Timetable.
- **Consensus.** Servers agreeing on one value even when some of them fail. See the [[Raft lab notes]].
- **Memoisation.** Keeping a result so it is never worked out twice. See [[Dynamic programming]].
- **Offline first.** An app that works from what it last saw, and catches up when it can. See the [[Decisions]].
` },
  ];

  return { projects, issues, events, modules, entries, types, terms, notes };
}
