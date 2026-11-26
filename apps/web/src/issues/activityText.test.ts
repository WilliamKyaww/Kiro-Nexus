// The issue activity as plain sentences (wireframe features, Requirement 11.1).
import { describe, expect, it } from "vitest";
import type { ActivityEntry } from "@nexus/schema";
import { activitySentence } from "./activityText";

const base = { id: "x", at: "2026-11-25T10:00:00.000Z", issueId: "iss_01KAR5Y3S2M8Q4K7Y2C9X5V6B3", issueKey: "NEX-1" };
const you = (rest: Partial<ActivityEntry>): ActivityEntry => ({ ...base, actor: { kind: "you" }, action: "changed", ...rest });
const AGENT = "Edit by nexus-test-double (test double, not AI)";
const agent = (rest: Partial<ActivityEntry>): ActivityEntry => ({ ...base, actor: { kind: "agent", label: AGENT }, action: "changed", ...rest });
const link = { notePath: "meetings/2026-11-24 kickoff.md", headingSlug: "actions", headingText: "Actions" };

describe("activity sentences", () => {
  it("describes manual changes with their old and new values", () => {
    expect(activitySentence(you({ action: "created" }))).toBe("You created this issue.");
    expect(activitySentence(you({ field: "due", from: { date: "2026-12-05" }, to: { date: "2026-12-08" } }))).toBe("You changed the due date from 5 Dec 2026 to 8 Dec 2026.");
    expect(activitySentence(you({ field: "due", from: null, to: { date: "2026-12-08" } }))).toBe("You set the due date to 8 Dec 2026.");
    expect(activitySentence(you({ field: "due", from: { date: "2026-12-08" }, to: null }))).toBe("You removed the due date (it was 8 Dec 2026).");
    expect(activitySentence(you({ field: "status", from: "todo", to: "done" }))).toBe("You changed the status from To do to Done.");
    expect(activitySentence(you({ field: "priority", from: "medium", to: "urgent" }))).toBe("You changed the priority from Medium to Urgent.");
    expect(activitySentence(you({ field: "title", from: "Old", to: "New" }))).toBe("You changed the title from “Old” to “New”.");
    expect(activitySentence(you({ field: "description" }))).toBe("You edited the description.");
    expect(activitySentence(you({ field: "assignee", from: null, to: "Hein" }))).toBe("You assigned it to Hein.");
    expect(activitySentence(you({ field: "assignee", from: "Hein", to: "Will" }))).toBe("You changed the assignee from Hein to Will.");
    expect(activitySentence(you({ field: "assignee", from: "Will", to: null }))).toBe("You unassigned Will.");
    expect(activitySentence(you({ action: "linked", field: "noteLinks", to: link }))).toBe("You linked the note meetings/2026-11-24 kickoff › Actions.");
    expect(activitySentence(you({ action: "unlinked", field: "noteLinks", from: link }))).toBe("You removed the link to meetings/2026-11-24 kickoff › Actions.");
    expect(activitySentence(you({ action: "moved", field: "status", from: "todo", to: "in_progress" }))).toBe("You moved it from To do to In progress.");
    expect(activitySentence(you({ action: "moved", field: "status", from: "todo", to: "todo" }))).toBe("You reordered it in To do.");
  });

  it("describes an agent's proposal with its review outcome", () => {
    expect(activitySentence(agent({ field: "due", from: { date: "2026-12-05" }, to: { date: "2026-12-03" }, outcome: "accepted" })))
      .toBe(`${AGENT} proposed the due date 3 Dec 2026, accepted.`);
    expect(activitySentence(agent({ action: "created", outcome: "pending" }))).toBe(`${AGENT} proposed this issue, awaiting review.`);
    expect(activitySentence(agent({ action: "linked", field: "noteLinks", to: link, outcome: "rejected" }))).toBe(`${AGENT} proposed a link to meetings/2026-11-24 kickoff › Actions, rejected.`);
    expect(activitySentence(agent({ field: "due", to: { date: "2026-12-04" }, outcome: "superseded" }))).toBe(`${AGENT} proposed the due date 4 Dec 2026, rejected and corrected.`);
    expect(activitySentence(agent({ field: "title", to: "Build the month view", outcome: "conflicted" }))).toBe(`${AGENT} proposed the title “Build the month view”, in conflict.`);
    const demo: ActivityEntry = { ...base, actor: { kind: "demo", label: "Demo operations (fixed, not AI)" }, action: "changed", field: "due", to: { date: "2026-12-03" }, outcome: "pending" };
    expect(activitySentence(demo)).toBe("Demo operations (fixed, not AI) proposed the due date 3 Dec 2026, awaiting review.");
    expect(activitySentence({ ...base, actor: { kind: "unrecorded" }, action: "created" })).toBe("This issue was created.");
  });

  it("never uses the review bar's arrow, so its texts stay unique on the page", () => {
    const sentence = activitySentence(you({ field: "due", from: { date: "2026-12-05" }, to: { date: "2026-12-03" } }));
    expect(sentence).not.toContain("→");
  });
});
