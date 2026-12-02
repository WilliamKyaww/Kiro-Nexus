import { describe, expect, it } from "vitest";
import type { Conversation, Message, StoredAnswer } from "../ask/ask";
import { followUps } from "./followUps";

const answer: StoredAnswer = {
  facts: [{ text: "The board records the calendar work.", sources: ["S1"] }],
  unconfirmed: [{ text: "Ownership of the release note.", sources: [] }],
  suggestions: [{ text: "Create it now.", sources: [] }],
  discrepancies: [], insufficientEvidence: false, insufficientReason: null, removedCitations: 0, demoted: 0,
  citations: { S1: { handle: "S1", label: "Calendar work", target: { kind: "issue", key: "DEMO-2" } } },
};
const reply: Message = {
  id: "fictional-reply", role: "assistant", status: "complete", authority: "ask",
  at: "2026-12-02T12:00:00Z", runId: "fictional-run", answer, text: null, meta: null, error: null,
};
const thread = (messages: Message[], activeRun: string | null = null): Conversation => ({
  id: "fictional-thread", title: "Fictional project", createdAt: reply.at, updatedAt: reply.at, activeRun, messages,
});

describe("suggested follow-ups", () => {
  it("uses cited findings and unconfirmed points without making a suggestion into a claim", () => {
    const prompts = followUps(thread([reply]), "");
    expect(prompts).toMatchObject([
      { label: "Explain the evidence", mode: "ask", prompt: expect.stringContaining(answer.facts[0]!.text) },
      { label: "Check an unconfirmed point", mode: "ask", prompt: expect.stringContaining(answer.unconfirmed![0]!.text) },
    ]);
    expect(JSON.stringify(prompts)).not.toContain("Create it now");
    expect(followUps(thread([{ ...reply, answer: { ...answer, insufficientEvidence: true } }]), "")).toEqual([]);
  });

  it("prompts for a code explanation in Chat and omits inline code", () => {
    const chat: Message = { ...reply, authority: "chat", answer: null, text: "Example: `word`." };
    expect(followUps(thread([chat]), "")).toEqual([]);
    expect(followUps(thread([{ ...chat, text: "~~~js\nconst word = 'fictional';\n~~~" }]), "")).toEqual([
      { mode: "chat", label: "Explain the code", prompt: "Walk me through the code in your previous answer." },
    ]);
  });

  it("stays out of an existing draft, ongoing run, failed or cancelled turn, and Edit", () => {
    expect(followUps(thread([]), "")).toEqual([]);
    expect(followUps(thread([reply]), " Existing draft ")).toEqual([]);
    expect(followUps(thread([reply], "run-pending"), "")).toEqual([]);
    for (const status of ["running", "failed", "cancelled"] as const) {
      expect(followUps(thread([reply, { ...reply, status }]), "")).toEqual([]);
    }
    expect(followUps(thread([{ ...reply, authority: "edit" }]), "")).toEqual([]);
  });
});
