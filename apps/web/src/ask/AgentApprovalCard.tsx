import { useEffect, useRef } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Link, useLocation, useNavigate } from "react-router";
import { localDateOf, localTimeOf, type AgentApproval, type EventTime } from "@nexus/schema";
import { api, notePathParam } from "../api";
import { DraftNote } from "../chat/ChatToolCards";
import { ErrorNote } from "../components/ErrorNote";
import { changeUrl } from "../review/review";
import { kindLabel } from "../timetable/TimetableDialogs";
import { WEEKDAYS } from "../timetable/layout";

const statuses = { pending: "Awaiting your decision", processing: "Applying", in_review: "Awaiting review", accepted: "Accepted", rejected: "Rejected", conflicted: "Conflict", expired: "Expired" };
const issueStatus = { todo: "To do", in_progress: "In progress", done: "Done" };

const longDate = (date: string) => Intl.DateTimeFormat("en-GB", { dateStyle: "long", timeZone: "UTC" }).format(new Date(`${date}T12:00:00Z`));

function eventTime(time: EventTime) {
  const day = longDate("date" in time ? time.date : localDateOf(time.dateTime, time.timeZone));
  return "date" in time ? day : `${day}, ${localTimeOf(time.dateTime, time.timeZone)} (${time.timeZone})`;
}

const headings = { "issue.create": "Issue draft", "issue.status": "Issue draft", "event.create": "Calendar event preview", "event.update": "Event change",
  "timetable.create": "Timetable slot draft", "note.create": "Note draft" } as const;
const confirmLabels = { "issue.create": "Open for review", "issue.status": "Open for review", "event.create": "Confirm event", "event.update": "Confirm change",
  "timetable.create": "Add to timetable", "note.create": "Create note" } as const;

export function AgentApprovalCard({ approval, conversationId, actionable }: { approval: AgentApproval; conversationId: string; actionable: boolean }) {
  const client = useQueryClient();
  const navigate = useNavigate();
  const location = useLocation();
  const card = useRef<HTMLElement>(null);
  useEffect(() => {
    if (new URLSearchParams(location.search).get("approval") === approval.id) {
      card.current?.scrollIntoView({ block: "center" });
      card.current?.focus({ preventScroll: true });
    }
  }, [location.search, approval.id]);
  const draft = approval.draft;
  const navigateToReview = (item: AgentApproval) => {
    if (!item.review) return;
    const url = changeUrl({ kind: draft.kind === "issue.create" ? "record.create" : "record.updateField", file: ".nexus/issues.json", recordKey: item.review.key, changeId: item.review.changeId });
    navigate(`${url}&from=${encodeURIComponent(`/c/${conversationId}`)}`);
  };
  const decide = async (decision: "confirm" | "reject") => {
    const result = await api.post<AgentApproval>(`/agent-approvals/${approval.id}/decision`, { decision, agentId: approval.agentId, digest: approval.digest });
    await client.invalidateQueries({ queryKey: ["agent-run", approval.runId] });
    return result;
  };
  const answer = useMutation({ mutationFn: decide, onSuccess: item => { if (item.state === "in_review") navigateToReview(item); } });
  const heading = headings[draft.kind];
  const pending = approval.state === "pending" && actionable;
  const event = draft.kind === "event.create" ? { start: draft.event.start, zone: draft.zone } : draft.kind === "event.update" ? { start: draft.patch.start ?? draft.before.start, zone: draft.zone } : null;
  const eventHref = event && approval.reference ? `/calendar?month=${encodeURIComponent(("date" in event.start ? event.start.date : localDateOf(event.start.dateTime, event.zone)).slice(0, 7))}&event=${encodeURIComponent(approval.reference)}` : null;

  return <section className={draft.kind === "note.create" && pending ? "agent-approval" : "edit-card agent-approval"} aria-label={heading} id={approval.id} ref={card} tabIndex={-1}>
    {draft.kind === "note.create" && pending ? null : <h3>{heading}</h3>}
    {draft.kind === "issue.create" ? <dl><dt>Project</dt><dd>{draft.projectKey} · {draft.projectName}</dd><dt>Title</dt><dd>{draft.title}</dd>
      <dt>Priority</dt><dd>{draft.priority}</dd>{draft.description ? <><dt>Description</dt><dd>{draft.description}</dd></> : null}</dl> : null}
    {draft.kind === "issue.status" ? <dl><dt>Issue</dt><dd>{draft.key} · {draft.title}</dd><dt>Status</dt><dd>{issueStatus[draft.before]} → {issueStatus[draft.after]}</dd></dl> : null}
    {draft.kind === "event.create" ? <dl><dt>Title</dt><dd>{draft.event.title}</dd><dt>Calendar</dt><dd>Workspace calendar</dd>
      <dt>Starts</dt><dd>{eventTime(draft.event.start)}</dd>{draft.event.end ? <><dt>Ends</dt><dd>{eventTime(draft.event.end)}</dd></> : null}
      <dt>Reminder</dt><dd>{draft.event.reminder ? "On" : "Off"}</dd></dl> : null}
    {draft.kind === "event.update" ? <dl><dt>Event</dt><dd>{draft.before.title}</dd>
      {draft.patch.title !== undefined ? <><dt>Title</dt><dd>{draft.before.title} → {draft.patch.title}</dd></> : null}
      {draft.patch.start !== undefined ? <><dt>Starts</dt><dd>{eventTime(draft.before.start)} → {eventTime(draft.patch.start)}</dd></> : null}
      {draft.patch.end !== undefined ? <><dt>Ends</dt><dd>{draft.before.end ? eventTime(draft.before.end) : "No end"} → {draft.patch.end ? eventTime(draft.patch.end) : "No end"}</dd></> : null}</dl> : null}
    {draft.kind === "timetable.create" ? <dl><dt>Title</dt><dd>{draft.entry.title}</dd><dt>Kind</dt><dd>{kindLabel[draft.entry.kind]}</dd>
      <dt>When</dt><dd>Every {WEEKDAYS[draft.entry.weekday - 1]}, {draft.entry.start}–{draft.entry.end}</dd>
      {draft.moduleCode ? <><dt>Module</dt><dd>{draft.moduleCode}</dd></> : null}
      {draft.entry.location ? <><dt>Location</dt><dd>{draft.entry.location}</dd></> : null}
      {draft.entry.from || draft.entry.until ? <><dt>Weeks</dt><dd>{[draft.entry.from ? `From ${longDate(draft.entry.from)}` : null, draft.entry.until ? `until ${longDate(draft.entry.until)}` : null].filter(Boolean).join(" ")}</dd></> : null}</dl> : null}
    {draft.kind === "note.create" && pending ? <DraftNote path={draft.path} content={draft.content} summary={null} onCreate={async () => {
      const result = await decide("confirm");
      if (result.state !== "accepted" || !result.reference) throw new Error("Nexus could not create the note. Check the draft status.");
      return { path: result.reference };
    }} /> : null}
    <div className="row">
      <span role="status">{statuses[approval.state]}</span>
      {pending && draft.kind !== "note.create" ? <button className="btn btn-sm btn-primary" type="button" disabled={answer.isPending}
        onClick={() => answer.mutate("confirm")}>{confirmLabels[draft.kind]}</button> : null}
      {pending ? <button className="btn btn-sm" type="button" disabled={answer.isPending} onClick={() => answer.mutate("reject")}>Discard draft</button> : null}
      {approval.state === "in_review" && approval.review ? <button className="btn btn-sm" type="button" onClick={() => navigateToReview(approval)}>Go to review</button> : null}
      {eventHref ? <Link to={eventHref}>Open event</Link> : null}
      {approval.state === "accepted" && draft.kind === "timetable.create" ? <Link to="/timetable">Open timetable</Link> : null}
      {approval.state === "accepted" && draft.kind === "note.create" && approval.reference ? <Link to={notePathParam(approval.reference)}>Open note</Link> : null}
    </div>
    <details className="agent-run-details"><summary>Approval receipt</summary><p>{approval.id}</p></details>
    {answer.error ? <ErrorNote error={answer.error} /> : null}
  </section>;
}
