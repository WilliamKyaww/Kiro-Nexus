import { fromMarkdown } from "mdast-util-from-markdown";
import type { RootContent } from "mdast";
import type { Conversation, Message } from "../ask/ask";

export interface FollowUp {
  label: string;
  prompt: string;
  mode: "ask" | "chat";
}

function hasCode(node: RootContent): boolean {
  if (node.type === "code") return !!node.value.trim();
  return "children" in node && node.children.some((child) => hasCode(child as RootContent));
}

function excerpt(value: string): string {
  return value.trim().replace(/\s+/g, " ").slice(0, 160);
}

function fromAnswer(message: Message): FollowUp[] {
  const a = message.answer;
  if (!a || a.insufficientEvidence) return [];
  const confirmed = a.facts.find((item) => item.text.trim() && !item.unsupported && item.sources.some((id) => Object.hasOwn(a.citations, id)));
  const unconfirmed = a.tracking?.find((item) => !item.confirmed && item.action.trim())?.action
    ?? a.unconfirmed?.find((item) => item.text.trim())?.text;
  const prompts: FollowUp[] = [];
  if (confirmed) prompts.push({
    mode: "ask",
    label: "Explain the evidence",
    prompt: `Which sources support this finding, and what do they say?\n\n${excerpt(confirmed.text)}`,
  });
  if (unconfirmed) prompts.push({
    mode: "ask",
    label: "Check an unconfirmed point",
    prompt: `What evidence is available for this unconfirmed point?\n\n${excerpt(unconfirmed)}`,
  });
  return prompts;
}

export function followUps(conversation: Conversation, draft: string): FollowUp[] {
  if (draft.length || conversation.activeRun) return [];
  const last = conversation.messages.at(-1);
  if (last?.role !== "assistant" || last.status !== "complete" || last.authority === "edit" || last.edit || last.correctionOf) return [];
  if (last.authority === "agent") return [];
  if (last.authority === "chat") {
    if (last.text && fromMarkdown(last.text).children.some(hasCode)) {
      return [{ mode: "chat", label: "Explain the code", prompt: "Walk me through the code in your previous answer." }];
    }
    return [];
  }
  return fromAnswer(last);
}
