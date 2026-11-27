// R7-5 (Astra 6.2's review R7): a note's date validated a false due date. With the kickoff's
// Actions and NEX-1 (due 5 December) read, "NEX-1 is due on 24 November and is in progress" was
// recorded as a fact and passed every check of the live evaluator: the note's date (24 November,
// in its file name and heading) satisfied the date check, and the correct status supplied the
// positive evidence. Reproduced with the production read tools and handle registry, the
// validator and the first-turn evaluator with full issue records, in a copy of the fictional
// sample. No provider is called: each raw answer stands in for a model's final_answer.
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { evaluateTurn } from "../../../scripts/live-ask-check.mjs";
import { SearchIndex } from "../notes/search";
import { ReviewEngine } from "../review/engine";
import { WorkspaceService, copySampleWorkspace } from "../workspace/service";
import { validateAnswer, type AnswerItem } from "./answer";
import { HandleRegistry } from "./handles";
import { makeAskTools, newConsulted } from "./tools";
import { readOnlyWorkspace } from "./workspace";

const NOTE = "meetings/2026-11-24 kickoff.md";
const JUDGE = "Will writes the judge instructions";
const CAL = "Hein builds the calendar view";
const NEX1_AS_READ = "Not confirmed: the record Nexus read says NEX-1 (Build calendar view) is in progress and due on 5 December 2026.";
const SENTENCES = ["“Will writes the judge instructions” has no matching issue.", "“Hein builds the calendar view” is tracked by NEX-1 (Build calendar view, in progress)."];
const REVIEWERS_CASE = "NEX-1 is due on 24 November and is in progress.";
const complete = { read: 1, total: 1, complete: true };
let base: string;
let service: WorkspaceService;
let index: SearchIndex;
let engine: ReviewEngine;

beforeEach(async () => {
  base = await mkdtemp(join(tmpdir(), "nexus-evidence-r7-"));
  const ws = await copySampleWorkspace(join(process.cwd(), "samples", "meeting-workspace"), join(base, "ws"));
  service = await WorkspaceService.open(ws, { lock: { pid: process.pid, instanceId: `evidence-r7-${Date.now()}`, port: null, startedAt: new Date().toISOString() } });
  index = await SearchIndex.build(service);
  engine = await ReviewEngine.load(service, () => undefined, () => undefined);
});
afterEach(async () => { index.dispose(); await service.close(); await rm(base, { recursive: true, force: true }); });

/** The kickoff's Actions section and the issue records, read through the production tools. */
async function readKickoff() {
  const handles = new HandleRegistry();
  const tools = makeAskTools(readOnlyWorkspace(service, index, engine), handles, newConsulted());
  const actions = ((await tools.read_note_section({ path: NOTE, headingSlug: "actions" })) as { handle: string }).handle;
  const issues = (await tools.query_issues({})).issues;
  return { handles, tools, actions, nex1: issues.find((i) => i.key === "NEX-1")!.handle, issues };
}
const entry = (action: string, source: string, status: "tracked" | "untracked", issues: string[] = []) => ({ action, source, status, issues, reason: "" });
const texts = (items: AnswerItem[]) => items.map((i) => i.text);

describe("R7-5: only an issue's due field establishes its deadline", () => {
  // Each states a deadline for NEX-1 that is the note's date, beside a correct status.
  const FALSE_DEADLINES = [
    REVIEWERS_CASE,
    "NEX-1 is due on 2026-11-24 and is in progress.",
    "NEX-1 is in progress and due on 24 November.",
    "The calendar view is due on 24 November and is in progress.",
    "NEX-1 has a 24 November deadline and is in progress.",
    "NEX-1 is in progress, due 24 November 2026.",
    "NEX-1 is scheduled for 24 November and is in progress.",
    "NEX-1 is in progress and needs doing by 24 November.",
    "The kickoff note says NEX-1 is due on 24 November, and it is in progress.",
    // The second date continues the deadline of the first clause.
    "NEX-1 is due on 5 December and 24 November, and is in progress.",
  ];

  it("does not record a deadline that only the note's date supports (the reviewer's case and its wordings)", async () => {
    const { handles, actions, nex1 } = await readKickoff();
    const right = [entry(JUDGE, actions, "untracked"), entry(CAL, actions, "tracked", [nex1])];
    for (const text of FALSE_DEADLINES) {
      for (const sources of [[actions, nex1], [nex1]]) {
        for (const kind of ["facts", "discrepancies"] as const) {
          const r = validateAnswer({ [kind]: [{ text, sources }], tracking: right }, handles, complete);
          const where = `${kind}: ${text} (${sources.join(",")})`;
          expect(texts(r.facts), where).toEqual(SENTENCES);
          expect(r.discrepancies, where).toEqual([]);
          // When the clause is about the action in a cited section, the qualifier names its checkbox too.
          expect(r.unconfirmed, where).toEqual([{ text, sources, qualifier: expect.stringMatching(/^Not confirmed: the record Nexus read says NEX-1 \(Build calendar view\) is in progress and due on 5 December 2026(\.|, and the note marks “Hein builds the calendar view” as not done\.)$/) }]);
        }
      }
    }
  });

  it("still records a true deadline and status, and the meeting's date from the dated note (R6-6 kept)", async () => {
    const { handles, actions, nex1 } = await readKickoff();
    const right = [entry(JUDGE, actions, "untracked"), entry(CAL, actions, "tracked", [nex1])];
    for (const text of [
      "NEX-1 is due on 5 December and is in progress.",
      "NEX-1 is in progress and due on 2026-12-05.",
      "The calendar view has a 5 December deadline and is in progress.",
      // The note establishes the meeting's date; the record, the status.
      "The kickoff note dated 24 November lists the calendar view, and NEX-1 is in progress.",
    ]) {
      const r = validateAnswer({ facts: [{ text, sources: [actions, nex1] }], tracking: right }, handles, complete);
      expect(texts(r.facts), text).toEqual([...SENTENCES, text]);
      expect(r.unconfirmed, text).toEqual([]);
    }
    // "By" makes a deadline only just before the date.
    const author = "The kickoff note was written by Riley on 24 November, and NEX-1 is in progress.";
    expect(texts(validateAnswer({ facts: [{ text: author, sources: [actions, nex1] }], tracking: [] }, handles, complete).facts)).toEqual([author]);
    // A plain denial is still demoted, as in R6-6.
    const denial = "The calendar view is not due on 5 December.";
    const d = validateAnswer({ facts: [{ text: denial, sources: [nex1] }], tracking: right }, handles, complete);
    expect(d.unconfirmed).toEqual([{ text: denial, sources: [nex1], qualifier: NEX1_AS_READ }]);
  });

  it("lets a discrepancy give the deadline a note writes, but not a fact", async () => {
    const project = service.listProjects()[0]!;
    await service.createNote("meetings/2026-11-26 lamps.md", "# Lamps check, 26 November 2026\n\nFictional sample data.\n\n## Actions\n\n- [ ] Riley packs the lamps by 3 December\n");
    await service.createIssue({ projectId: project.id, title: "Pack the lamps", due: { date: "2026-12-05" }, noteLinks: [{ notePath: "meetings/2026-11-26 lamps.md", headingSlug: "actions", headingText: "Actions" }] }); // NEX-2, to do
    const { handles, tools, issues } = await readKickoff();
    const lamps = ((await tools.read_note_section({ path: "meetings/2026-11-26 lamps.md", headingSlug: "actions" })) as { handle: string }).handle;
    const nex2 = issues.find((i) => i.key === "NEX-2")!.handle;
    const two = { read: 2, total: 2, complete: true };
    // The qualifier also names the note's checkbox for the lamps, which the clause is about.
    const NEX2_AS_READ = expect.stringMatching(/^Not confirmed: the record Nexus read says NEX-2 \(Pack the lamps\) is to do and due on 5 December 2026/);
    // The note's side of a discrepancy: the deadline the note writes, checked in its lines.
    const fair = "The note gives the lamps a 3 December deadline, but NEX-2 is due on 5 December.";
    expect(texts(validateAnswer({ discrepancies: [{ text: fair, sources: [lamps, nex2] }] }, handles, two).discrepancies)).toEqual([fair]);
    // As a fact, the note's deadline is not NEX-2's: only its due field says that.
    const asFact = validateAnswer({ facts: [{ text: fair, sources: [lamps, nex2] }] }, handles, two);
    expect(asFact.facts).toEqual([]);
    expect(asFact.unconfirmed).toEqual([{ text: fair, sources: [lamps, nex2], qualifier: NEX2_AS_READ }]);
    // A deadline the note does not write is not the note's side either.
    const invented = "The note gives the lamps a 26 November deadline, but NEX-2 is due on 5 December.";
    const r = validateAnswer({ discrepancies: [{ text: invented, sources: [lamps, nex2] }] }, handles, two);
    expect(r.discrepancies).toEqual([]);
    expect(r.unconfirmed).toEqual([{ text: invented, sources: [lamps, nex2], qualifier: NEX2_AS_READ }]);
    // A clause that names the issue states the record's deadline, whatever the note says.
    const named = "NEX-2 is due on 3 December, but it is to do.";
    expect(validateAnswer({ discrepancies: [{ text: named, sources: [lamps, nex2] }] }, handles, two).discrepancies).toEqual([]);
  });
});

describe("R7-5: the live-check evaluator judges the deadline the same way", () => {
  const options = { actionsHeadingExists: true, existingIssues: new Set(["NEX-1"]) };
  const failures = (answer: unknown) => evaluateTurn({ status: "complete", answer }, 1, { ...options, records: service.listIssues() }).filter((c) => !c.ok).map((c) => `${c.name}: ${c.detail}`);
  const STRAY = /^Turn 1: the recorded facts and discrepancies say nothing else about these actions: /;

  it("fails the reviewer's statement when it is shown as recorded, and passes once it is under Not confirmed", async () => {
    const { handles, actions, nex1 } = await readKickoff();
    const right = [entry(JUDGE, actions, "untracked"), entry(CAL, actions, "tracked", [nex1])];
    for (const text of [REVIEWERS_CASE, "NEX-1 has a 24 November deadline and is in progress.", "NEX-1 is due on 5 December and 24 November, and is in progress."]) {
      for (const kind of ["facts", "discrepancies"] as const) {
        // As the R6 validator rendered it: correct entries, plus the statement as recorded.
        const shown = validateAnswer({ tracking: right }, handles, complete);
        shown[kind].push({ text, sources: [actions, nex1] });
        const f = failures(shown);
        expect(f, `${kind}: ${text}`).toHaveLength(1);
        expect(f[0]).toMatch(STRAY);
        expect(f[0]).toContain(text);
        expect(f[0]).toContain("deadline");
      }
      const validated = validateAnswer({ facts: [{ text, sources: [actions, nex1] }], tracking: right }, handles, complete);
      expect(texts(validated.unconfirmed), text).toEqual([text]);
      expect(failures(validated), text).toEqual([]);
    }
  });

  it("passes a true deadline and the meeting's date from the dated note", async () => {
    const { handles, actions, nex1 } = await readKickoff();
    const right = [entry(JUDGE, actions, "untracked"), entry(CAL, actions, "tracked", [nex1])];
    for (const text of ["NEX-1 is due on 5 December and is in progress.", "The kickoff note dated 24 November lists the calendar view, and NEX-1 is in progress."]) {
      const answer = validateAnswer({ facts: [{ text, sources: [actions, nex1] }], tracking: right }, handles, complete);
      expect(texts(answer.facts), text).toContain(text);
      expect(failures(answer), text).toEqual([]);
    }
  });
});
