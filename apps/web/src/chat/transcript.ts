import type { AnswerItem, Citation, Conversation, Message } from "../ask/ask";

const plain = (s: string) => s.replace(/[\\`*_{}\[\]()<>#+!|~]/g, "\\$&").replace(/\r?\n/g, "\n  ");
const sourceTarget = ({ target }: Citation) => target.kind === "issue"
  ? target.key
  : target.path + (target.headingSlug ? "#" + target.headingSlug : "");
const source = (c: Citation) => `${plain(c.label)} (${plain(sourceTarget(c))})`;

function answerItem(item: AnswerItem, citations: Record<string, Citation>) {
  const sources = item.sources.flatMap((handle) => citations[handle] ? [source(citations[handle])] : []);
  const notes = [
    item.unsupported ? "Unsupported by a cited source" : "",
    item.qualifier ? plain(item.qualifier) : "",
    sources.length ? `Sources: ${sources.join(", ")}` : "",
  ].filter(Boolean);
  return `- ${plain(item.text)}${notes.map((note) => `\n  - ${note}`).join("")}`;
}

const editStates: Record<string, string> = {
  prepared: "Not written",
  pending: "Awaiting review",
  rejecting: "Being undone",
  conflicted: "Conflict",
  accepted: "Accepted",
  rejected: "Rejected and undone",
  superseded: "Replaced by a correction",
};

export function formatMessage(message: Message): string {
  if (message.role === "user") return message.text ?? "";
  const output: string[] = [];
  if (message.meta?.fixture) output.push("*Answer from the local provider test double.*");

  if (message.status === "running") output.push("*Answer still running.*");
  if (message.status === "cancelled") output.push("*Answer cancelled.*");
  if (message.status === "failed") output.push("*The answer failed.*");

  const a = message.status === "complete" ? message.answer : null;
  if (a) {
    if (a.insufficientEvidence) output.push(`**Not enough evidence.**${a.insufficientReason ? " " + plain(a.insufficientReason) : ""}`);
    const sections: Array<[string, AnswerItem[]]> = [
      ["Recorded facts", a.facts],
      ["Not confirmed by the evidence", a.unconfirmed ?? []],
      ["Discrepancies", a.discrepancies],
      ["Suggestions (not established facts)", a.suggestions],
    ];
    for (const [heading, items] of sections) {
      if (items.length) output.push(`### ${heading}\n\n${items.map((item) => answerItem(item, a.citations)).join("\n")}`);
    }
    if (a.tracking?.length) {
      const rows = a.tracking.map((entry) => {
        const citation = a.citations[entry.source];
        const status = entry.confirmed ? entry.status : "unconfirmed";
        const details = [entry.reason, entry.problem].flatMap((part) => part ? [plain(part)] : []);
        for (const handle of entry.issues) {
          const issue = a.citations[handle];
          if (issue?.target.kind === "issue") details.push(`Issue: ${source(issue)}`);
        }
        if (citation) details.push(`Source: ${source(citation)}`);
        return `- ${plain(entry.action)} — ${status}${details.map((part) => `\n  - ${part}`).join("")}`;
      });
      output.push("### Issue tracking\n\n" + rows.join("\n"));
    }
    if (a.removedCitations) output.push(`Nexus removed ${a.removedCitations} unverified citation${a.removedCitations === 1 ? "" : "s"}.`);
  } else if (message.status === "complete" && message.text) {
    output.push(message.text);
  }

  if (message.edit) {
    const changes = message.edit.changes.map((change) => `- ${plain(change.summary)} — ${editStates[change.state] ?? "Review status unavailable"}`);
    const failures = message.edit.failedFiles.map(({ path }) => `- Write failed for ${plain(path === ".nexus/issues.json" ? "issue data" : path)}.`);
    const rows = [...changes, ...failures];
    if (rows.length) output.push("### Edit outcomes when this turn was recorded\n\n" + rows.join("\n"));
  } else if (message.authority === "edit" && message.status === "complete") {
    output.push("Nexus proposed no changes.");
  }
  return output.join("\n\n");
}

export function formatTranscript(conversation: Conversation): string {
  const messages = conversation.messages.map((m) => {
    const speaker = m.role === "user" ? "You" : "Nexus";
    const mode = m.authority === "agent" ? (m.agent?.name ?? "Agent") : m.authority === "edit" ? "Edit" : m.authority === "chat" ? "Chat" : "Ask";
    const body = formatMessage(m);
    return `## ${speaker} · ${mode}\n\n${m.role === "user" ? plain(body) : body}`;
  });
  return [`# ${plain(conversation.title.replace(/\s+/g, " ").trim())}`, ...messages].join("\n\n") + "\n";
}

export function transcriptFilename(title: string): string {
  const name = title.replace(/[^\p{L}\p{N}_-]+/gu, "-").replace(/^-+|-+$/g, "").slice(0, 70);
  return `nexus-${name || "conversation"}.md`;
}
