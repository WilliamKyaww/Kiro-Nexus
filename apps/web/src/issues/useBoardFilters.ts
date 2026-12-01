import { useSearchParams } from "react-router";
import { dueLocalDate, IssuePriority, IssueStatus, type ChangeView, type Issue } from "@nexus/schema";
import { addDays } from "../calendar/events";
import { boardOrder } from "./board";
import { isOverdue, useWorkspaceDay } from "./DueTag";
import { dueView } from "./proposed";

const DEADLINES = ["overdue", "today", "week", "undated"] as const;
const SORTS = ["rank", "due", "priority"] as const;
const FILTERS = ["q", "status", "priority", "assignee", "deadline", "label", "sort"] as const;

export function useBoardFilters(issues: Issue[], changes: ChangeView[]) {
  const [params, setParams] = useSearchParams();
  const day = useWorkspaceDay();
  const q = params.get("q") ?? "";
  const status: IssueStatus | "" = IssueStatus.safeParse(params.get("status")).data ?? "";
  const priority = IssuePriority.safeParse(params.get("priority")).data ?? "";
  const rawAssignee = params.get("assignee") ?? "";
  const assignee = rawAssignee === "unassigned" || rawAssignee.startsWith("person:") ? rawAssignee : "";
  const deadline = DEADLINES.find((value) => value === params.get("deadline")) ?? "";
  const sort = SORTS.find((value) => value === params.get("sort")) ?? "rank";
  const search = q.trim().toLowerCase();
  const label = params.get("label") ?? "";
  const filtered = Boolean(search || status || priority || assignee || deadline || label);
  const end = addDays(day.today, 6);
  const people = [...new Set(issues.flatMap((issue) => issue.assignee ? [issue.assignee] : []))].sort((a, b) => a.localeCompare(b, "en-GB"));
  const labels = new Map(issues.flatMap((issue) => issue.labels ?? []).map((value) => [value.toLowerCase(), value]));
  const rows = issues.map((issue) => {
    const due = dueView(issue, changes).accepted;
    return { issue, date: dueLocalDate(due, day.zone), late: isOverdue(due, issue.status, day) };
  });
  const matching = rows.filter(({ issue, date, late }) => {
    if (status && issue.status !== status) return false;
    if (priority && issue.priority !== priority) return false;
    if (assignee && (issue.assignee ? `person:${issue.assignee}` : "unassigned") !== assignee) return false;
    if (label && !issue.labels?.some((value) => value.toLowerCase() === label)) return false;
    if (search && ![issue.key, issue.title, issue.description, ...(issue.labels ?? [])].some((part) => part.toLowerCase().includes(search))) return false;
    switch (deadline) {
      case "overdue": return late;
      case "today": return date === day.today;
      case "week": return date !== null && date >= day.today && date <= end;
      case "undated": return date === null;
      default: return true;
    }
  }).sort((a, b) => {
    const order = sort === "due"
      ? (a.date ?? "9999-99-99").localeCompare(b.date ?? "9999-99-99")
      : sort === "priority" ? IssuePriority.options.indexOf(b.issue.priority) - IssuePriority.options.indexOf(a.issue.priority) : 0;
    return order || boardOrder(a.issue, b.issue);
  }).map(({ issue }) => issue);

  const setFilter = (field: typeof FILTERS[number], value: string) => {
    const next = new URLSearchParams(params);
    if (value && !(field === "sort" && value === "rank")) next.set(field, value);
    else next.delete(field);
    setParams(next, { replace: true });
  };
  const clear = () => {
    const next = new URLSearchParams(params);
    for (const field of FILTERS) next.delete(field);
    setParams(next, { replace: true });
  };
  return {
    q, status, priority, assignee, deadline, label, labels, sort, filtered, people, matching, setFilter, clear,
    open: rows.filter(({ issue }) => issue.status !== "done").length,
    overdue: rows.filter(({ late }) => late).length,
  };
}
