import { describe, expect, it } from "vitest";
import type { Conversation, Message } from "../ask/ask";
import { formatMessage, formatTranscript, transcriptFilename } from "./transcript";

const message: Message = {
  id: "fixture-turn", role: "assistant", at: "2026-12-02T12:00:00.000Z",
  text: null, answer: null, runId: null, status: "complete", meta: null, error: null,
};

describe("conversation Markdown", () => {
  it("retains qualifiers and verified workspace targets without route diagnostics", () => {
    const grounded: Message = {
      ...message,
      meta: {
        profileName: "fixture-private-label", model: "fictional-model", receivingHost: "private.example",
        fixture: true, mode: "tools", scopeNote: "Private scope", steps: 1, rejectedToolCalls: [], plainReplyIgnored: false,
      },
      answer: {
        facts: [{ text: "Leïla reviewed the plan.", sources: ["note", "issue", "unverified"], qualifier: "Recorded as a draft." }],
        unconfirmed: [{ text: "The public launch is unconfirmed.", sources: [], unsupported: true }],
        discrepancies: [], suggestions: [],
        tracking: [{ action: "Confirm launch", source: "note", status: "untracked", issues: [], reason: "Only the draft is present.", confirmed: false, problem: null }],
        insufficientEvidence: false, insufficientReason: null, demoted: 0, removedCitations: 1,
        citations: {
          note: { handle: "note", label: "Meeting notes", target: { kind: "note", path: "meetings/Fictional kickoff.md", headingSlug: "actions", headingText: "Actions" } },
          issue: { handle: "issue", label: "Fictional release", target: { kind: "issue", key: "DEMO-7" } },
        },
      },
    };
    const text = formatMessage(grounded);
    expect(text).toContain("Leïla reviewed the plan.");
    expect(text).toContain("Recorded as a draft.");
    expect(text).toContain("Meeting notes (meetings/Fictional kickoff.md\\#actions)");
    expect(text).toContain("Fictional release (DEMO-7)");
    expect(text).toContain("Unsupported by a cited source");
    expect(text).toContain("Confirm launch — unconfirmed");
    expect(text).toContain("local provider test double");
    expect(text).not.toMatch(/fixture-private-label|private\.example|Private scope/);
  });

  it("writes actual status and recorded Edit outcomes, preserving completed Chat Markdown", () => {
    const chat = "~~~js\n  const title = 'Café';\n\n  title;\n~~~";
    const conversation: Conversation = {
      id: "fictional-thread", title: "Fixture / planning", createdAt: message.at, updatedAt: message.at, activeRun: null,
      messages: [
        { ...message, role: "user", text: "Share a title.", authority: "chat" },
        { ...message, text: chat, authority: "chat" },
        { ...message, status: "running", text: "Unfinished secret detail" },
        { ...message, status: "cancelled" },
        {
          ...message, status: "failed", authority: "edit",
          error: { code: "PROVIDER", message: "fictional-credential-marker" },
          edit: {
            reviewRunId: "private-run", phase: "partial",
            changes: [{ kind: "note.replaceSpan", changeId: "private-change", file: "Plan.md", summary: "Update Plan.md", state: "pending", recordKey: null, dependsOn: [] }],
            failedFiles: [{ path: ".nexus/issues.json", error: "C:\\private-fixture-root" }],
          },
        },
      ],
    };
    const text = formatTranscript(conversation);
    for (const expected of ["# Fixture / planning", "## You · Chat", chat, "Answer still running", "Answer cancelled", "The answer failed", "when this turn was recorded", "Awaiting review", "Write failed for issue data"]) expect(text).toContain(expected);
    expect(text).not.toMatch(/fictional-credential-marker|private-fixture-root|private-run|private-change|Unfinished secret detail/);
    expect(transcriptFilename("../../CON: plan?*")).toBe("nexus-CON-plan.md");
    expect(transcriptFilename("...")).toBe("nexus-conversation.md");
  });
});
