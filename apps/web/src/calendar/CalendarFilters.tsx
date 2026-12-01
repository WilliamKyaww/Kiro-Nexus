import { EventCategory, type Project } from "@nexus/schema";
import { eventCategoryLabel } from "./events";

export function CalendarFilters({ projects, projectId, entries, category, update }: {
  projects: Project[]; projectId: string; entries: string; category: string;
  update: (updates: Record<string, string | null>, replace?: boolean) => void;
}) {
  const missingProject = projectId && !projects.some((project) => project.id === projectId);
  return (
    <div className="cal-filters" role="group" aria-label="Calendar filters">
      <label>Project
        <select value={projectId} onChange={(event) => update({ project: event.target.value || null }, true)}>
          <option value="">All projects</option>
          {missingProject ? <option value={projectId}>Project unavailable</option> : null}
          {projects.map((project) => <option key={project.id} value={project.id}>{project.key} · {project.name}</option>)}
        </select>
      </label>
      <label>Show
        <select value={entries} onChange={(event) => update({ entries: event.target.value || null }, true)}>
          <option value="">Events and deadlines</option>
          <option value="events">Events only</option>
          <option value="issues">Deadlines only</option>
        </select>
      </label>
      <label>Event category
        <select value={category} disabled={entries === "issues"} onChange={(event) => update({ category: event.target.value || null }, true)}>
          <option value="">All categories</option>
          {EventCategory.options.map((value) => <option key={value} value={value}>{eventCategoryLabel[value]}</option>)}
        </select>
      </label>
      {projectId || entries || category ? <button type="button" className="btn" onClick={() => update({ project: null, entries: null, category: null }, true)}>Reset filters</button> : null}
    </div>
  );
}
