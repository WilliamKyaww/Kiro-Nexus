// Calendar events from the service (wireframe features, Requirement 4). The shell refreshes
// ["events"] whenever a file under .nexus/ changes, in Nexus or outside it.
import { useQuery } from "@tanstack/react-query";
import type { EventsView } from "@nexus/schema";
import { api } from "../api";

export const eventsKey = ["events"] as const;
export const useEvents = () => useQuery({ queryKey: eventsKey, queryFn: () => api.get<EventsView>("/calendar/events"), retry: false });
