// Corner cards for calendar events (Will, 4 December 2026, DEC-131). Undo works through the same
// routes as the calendar: a change is set back with the edit's field check (R7-7), from the
// event's latest revision; a deleted event is added again from what was stored.
import type { QueryClient } from "@tanstack/react-query";
import type { CreateEventRequest, EventPatch, EventView } from "@nexus/schema";
import { api } from "../api";
import { notify } from "../shell/actionCards";
import { eventsKey } from "./useEvents";

const refreshEvents = (client: QueryClient) => Promise.all([
  client.invalidateQueries({ queryKey: ["upcoming"] }),
  client.invalidateQueries({ queryKey: eventsKey }),
]).catch(() => undefined);

const path = (id: string) => `/events/${encodeURIComponent(id)}`;

/** The fields that add a stored event again. */
function recreate(e: EventView): CreateEventRequest {
  const body: Record<string, unknown> = { title: e.title, start: e.start };
  for (const key of ["end", "reminder", "notePath", "category", "projectId", "issueId", "location", "description", "repeatCount"] as const) {
    if (e[key] !== undefined && e[key] !== null) body[key] = e[key];
  }
  return body as CreateEventRequest;
}

async function patchLatest(client: QueryClient, id: string, patch: EventPatch, expected: EventPatch): Promise<void> {
  try {
    const now = await api.get<EventView>(path(id));
    await api.patch<EventView>(path(id), { baseRevision: now.revision, patch, baseValues: expected });
  } finally { await refreshEvents(client); }
}

async function removeLatest(client: QueryClient, id: string): Promise<void> {
  try {
    const now = await api.get<EventView>(path(id));
    await api.del(`${path(id)}?baseRevision=${now.revision}`);
  } finally { await refreshEvents(client); }
}

/** Says an event was added; Undo deletes it, Redo adds it again. */
export function notifyEventAdded(client: QueryClient, saved: EventView): void {
  let id = saved.id;
  notify(`Added “${saved.title}”`, {
    undo: () => removeLatest(client, id),
    redo: async () => { try { id = (await api.post<EventView>("/events", recreate(saved))).id; } finally { await refreshEvents(client); } },
  });
}

/** Says an event changed (`text`); Undo sets the changed fields back, Redo changes them again. */
export function notifyEventChanged(client: QueryClient, id: string, text: string, patch: EventPatch, before: EventPatch): void {
  notify(text, { undo: () => patchLatest(client, id, before, patch), redo: () => patchLatest(client, id, patch, before) });
}

/** Says an event was deleted; Undo adds it again from what was stored, Redo deletes that. */
export function notifyEventDeleted(client: QueryClient, stored: EventView): void {
  let id = stored.id;
  notify(`Deleted “${stored.title}”`, {
    undo: async () => { try { id = (await api.post<EventView>("/events", recreate(stored))).id; } finally { await refreshEvents(client); } },
    redo: () => removeLatest(client, id),
  });
}
