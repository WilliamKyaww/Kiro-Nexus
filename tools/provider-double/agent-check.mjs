export function fixtureAgentCheck(body, variant) {
  if (variant === "agent-invalid") {
    return { findings: [{ text: "Fixture response with an unknown citation.", sources: ["unknown"] }] };
  }
  const latest = body.messages?.at(-1);
  let evidence;
  try { ({ evidence } = JSON.parse(latest?.content ?? "")); } catch { return { findings: [] }; }
  const draft = body.response_format?.json_schema?.name === "nexus_agent_check_with_drafts";
  const first = evidence?.[0];
  const findings = first && variant !== "agent-quiet" ? [{ text: "Fixture checked " + first.label + ".", sources: [first.id] }] : [];
  if (!draft) return { findings };
  const issue = evidence?.find((item) => item.kind === "issue");
  const suggestions = issue && variant !== "agent-quiet" ? [{
    text: "Consider marking " + issue.label + " done.",
    sources: [issue.id], statusChange: variant === "agent-advice" ? null : { source: issue.id, status: "done" },
  }] : [];
  return { findings, suggestions };
}
