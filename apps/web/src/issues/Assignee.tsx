// The assignee on a card or a backlog row: an initial on a colour that depends only on the name,
// with the name for assistive technology (and on hover), or nothing at all when unassigned.
import { useQuery } from "@tanstack/react-query";
import type { PeopleView } from "@nexus/schema";
import { api } from "../api";
import { avatarColour, initialOf } from "./avatar";
import "./issues.css";

export function AssigneeBadge({ name, showName = false }: { name: string | null | undefined; showName?: boolean }) {
  if (!name) return showName ? <span className="unassigned">Unassigned</span> : null;
  const colour = avatarColour(name);
  return (
    <span className="assignee" title={`Assigned to ${name}`} data-testid="assignee">
      <span className={`avatar${colour > 1 ? ` avatar-${colour}` : ""}`} aria-hidden="true">{initialOf(name)}</span>
      {showName ? <span className="assignee-name">{name}</span> : <span className="visually-hidden">Assigned to {name}</span>}
    </span>
  );
}

/** Names already used in the workspace, for the assignee field's suggestions. */
export function usePeople(): string[] {
  const people = useQuery({ queryKey: ["people"], queryFn: () => api.get<PeopleView>("/people") });
  return people.data?.names ?? [];
}
