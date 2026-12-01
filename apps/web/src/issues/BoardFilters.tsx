import { IssuePriority, IssueStatus } from "@nexus/schema";
import { priorityLabel, statusLabel } from "../format";
import type { useBoardFilters } from "./useBoardFilters";

export function BoardFilters({ filters }: { filters: ReturnType<typeof useBoardFilters> }) {
  const knownAssignee = filters.people.some((person) => `person:${person}` === filters.assignee);
  return (
    <div className="board-filters" role="group" aria-label="Issue filters">
      <label>Search issues
        <input type="search" value={filters.q} maxLength={200} onChange={(e) => filters.setFilter("q", e.target.value)} />
      </label>
      <label>Status
        <select value={filters.status} onChange={(e) => filters.setFilter("status", e.target.value)}>
          <option value="">All statuses</option>
          {IssueStatus.options.map((value) => <option key={value} value={value}>{statusLabel[value]}</option>)}
        </select>
      </label>
      <label>Priority
        <select value={filters.priority} onChange={(e) => filters.setFilter("priority", e.target.value)}>
          <option value="">Any priority</option>
          {IssuePriority.options.map((value) => <option key={value} value={value}>{priorityLabel[value]}</option>)}
        </select>
      </label>
      <label>Assignee
        <select value={filters.assignee} onChange={(e) => filters.setFilter("assignee", e.target.value)}>
          <option value="">Anyone</option>
          <option value="unassigned">Unassigned</option>
          {filters.people.map((person) => <option key={person} value={`person:${person}`}>{person}</option>)}
          {filters.assignee.startsWith("person:") && !knownAssignee ? <option value={filters.assignee}>{filters.assignee.slice(7)}</option> : null}
        </select>
      </label>
      <label>Deadline
        <select value={filters.deadline} onChange={(e) => filters.setFilter("deadline", e.target.value)}>
          <option value="">Any due date</option>
          <option value="overdue">Overdue</option>
          <option value="today">Due today</option>
          <option value="week">Next 7 days</option>
          <option value="undated">No due date</option>
        </select>
      </label>
      {filters.labels.size || filters.label ? <label>Label
        <select value={filters.label} onChange={(event) => filters.setFilter("label", event.target.value)}>
          <option value="">Any label</option>
          {[...filters.labels].sort(([a], [b]) => a.localeCompare(b, "en-GB")).map(([key, value]) =>
            <option key={key} value={key}>{value}</option>)}
          {filters.label && !filters.labels.has(filters.label) ? <option value={filters.label}>{filters.label}</option> : null}
        </select>
      </label> : null}
      <label>Sort by
        <select value={filters.sort} onChange={(e) => filters.setFilter("sort", e.target.value)}>
          <option value="rank">Board order</option>
          <option value="due">Due date</option>
          <option value="priority">Priority</option>
        </select>
      </label>
      {filters.filtered || filters.q || filters.sort !== "rank" ? <button type="button" className="btn" onClick={filters.clear}>Reset filters</button> : null}
    </div>
  );
}
