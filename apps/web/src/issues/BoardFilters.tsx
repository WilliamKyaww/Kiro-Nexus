// The board's filter bar (nexus-refresh): a search field and compact pills, as in Linear and
// Temporal. Each control keeps its label for assistive technology (visually hidden); a pill that
// narrows the list is highlighted.
import { IssuePriority, IssueStatus } from "@nexus/schema";
import { Icon } from "../components/Icon";
import { priorityLabel, statusLabel } from "../format";
import type { useBoardFilters } from "./useBoardFilters";

function Pill({ label, value, set, children }: { label: string; value: string; set: (v: string) => void; children: React.ReactNode }) {
  return (
    <label className={`fpill${value ? " is-set" : ""}`}>
      <span className="visually-hidden">{label}</span>
      <select value={value} onChange={(e) => set(e.target.value)}>{children}</select>
      <Icon name="chevron-down" className="fpill-chev" />
    </label>
  );
}

export function BoardFilters({ filters }: { filters: ReturnType<typeof useBoardFilters> }) {
  const knownAssignee = filters.people.some((person) => `person:${person}` === filters.assignee);
  return (
    <div className="board-filters filter-bar" role="group" aria-label="Issue filters">
      <label className="fsearch">
        <span className="visually-hidden">Search issues</span>
        <Icon name="search" />
        <input type="search" value={filters.q} maxLength={200} placeholder="Filter issues" onChange={(e) => filters.setFilter("q", e.target.value)} />
      </label>
      <Pill label="Status" value={filters.status} set={(v) => filters.setFilter("status", v)}>
        <option value="">All statuses</option>
        {IssueStatus.options.map((value) => <option key={value} value={value}>{statusLabel[value]}</option>)}
      </Pill>
      <Pill label="Priority" value={filters.priority} set={(v) => filters.setFilter("priority", v)}>
        <option value="">Any priority</option>
        {IssuePriority.options.map((value) => <option key={value} value={value}>{priorityLabel[value]}</option>)}
      </Pill>
      <Pill label="Assignee" value={filters.assignee} set={(v) => filters.setFilter("assignee", v)}>
        <option value="">Anyone</option>
        <option value="unassigned">Unassigned</option>
        {filters.people.map((person) => <option key={person} value={`person:${person}`}>{person}</option>)}
        {filters.assignee.startsWith("person:") && !knownAssignee ? <option value={filters.assignee}>{filters.assignee.slice(7)}</option> : null}
      </Pill>
      <Pill label="Deadline" value={filters.deadline} set={(v) => filters.setFilter("deadline", v)}>
        <option value="">Any due date</option>
        <option value="overdue">Overdue</option>
        <option value="today">Due today</option>
        <option value="week">Next 7 days</option>
        <option value="undated">No due date</option>
      </Pill>
      {filters.labels.size || filters.label ? (
        <Pill label="Label" value={filters.label} set={(v) => filters.setFilter("label", v)}>
          <option value="">Any label</option>
          {[...filters.labels].sort(([a], [b]) => a.localeCompare(b, "en-GB")).map(([key, value]) => <option key={key} value={key}>{value}</option>)}
          {filters.label && !filters.labels.has(filters.label) ? <option value={filters.label}>{filters.label}</option> : null}
        </Pill>
      ) : null}
      <span className="filter-spacer" />
      <Pill label="Sort by" value={filters.sort === "rank" ? "" : filters.sort} set={(v) => filters.setFilter("sort", v || "rank")}>
        <option value="">Board order</option>
        <option value="due">Due date</option>
        <option value="priority">Priority</option>
      </Pill>
      {filters.filtered || filters.q || filters.sort !== "rank" ? <button type="button" className="btn btn-ghost btn-sm" onClick={filters.clear}>Reset filters</button> : null}
    </div>
  );
}
