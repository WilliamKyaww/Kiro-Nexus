export function fixtureAgentCheck(body, variant) {
  if (variant === "agent-invalid") {
    return { findings: [{ text: "Fixture response with an unknown citation.", sources: ["unknown"] }] };
  }
  const latest = body.messages?.at(-1);
  let evidence;
  try { ({ evidence } = JSON.parse(latest?.content ?? "")); } catch { return { findings: [] }; }
  if (!evidence?.length) return { findings: [] };
  const first = evidence[0];
  return { findings: [{ text: "Fixture checked " + first.label + ".", sources: [first.id] }] };
}
