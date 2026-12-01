// Stream A (wireframe features, Requirements 4 to 7): calendar event routes.
//
// The list is `GET /api/v1/calendar/events`, not `GET /api/v1/events` as first planned:
// `GET /api/v1/events` is already the live event stream (architecture 4.1). Creating, reading
// one, changing and deleting use `/api/v1/events` and `/api/v1/events/:id`.
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { CreateEventRequest, EventId, EventOccurrenceId, UpdateEventRequest, type EventsView, type EventView } from "@nexus/schema";
import type { RouteContext } from "../app";
import { NexusError } from "../errors";
import type { AppState } from "../state";
import { createEvent, deleteEvent, eventsView, getEvent, readEvents, updateEvent } from "./store";

const Day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Expected YYYY-MM-DD");
const RangeQuery = z.object({ from: Day.optional(), to: Day.optional() });
const DeleteQuery = z.object({ baseRevision: z.coerce.number().int().min(0) });

function eventId(params: unknown, allowOccurrences = false): string {
  const id = (params as { id?: string }).id ?? "";
  // An ID that cannot exist is the same as one that has gone.
  if (!(allowOccurrences ? EventOccurrenceId : EventId).safeParse(id).success) throw new NexusError("NOT_FOUND", "This event no longer exists.");
  return id;
}

export function calendarRoutes(state: AppState) {
  return (app: FastifyInstance, { parse }: RouteContext): void => {
    app.get("/api/v1/calendar/events", async (request): Promise<EventsView> => {
      const range = parse(RangeQuery, request.query);
      const service = state.requireService();
      return eventsView(await readEvents(service), service.manifest.timeZone, range);
    });
    app.get("/api/v1/events/:id", async (request): Promise<EventView> => getEvent(state.requireService(), eventId(request.params, true)));
    app.post("/api/v1/events", async (request, reply) => {
      const body = parse(CreateEventRequest, request.body);
      return reply.code(201).send(await createEvent(state.requireService(), body));
    });
    app.patch("/api/v1/events/:id", async (request): Promise<EventView> => {
      const id = eventId(request.params);
      const body = parse(UpdateEventRequest, request.body);
      return updateEvent(state.requireService(), id, body.baseRevision, body.patch, body.baseValues);
    });
    app.delete("/api/v1/events/:id", async (request) => {
      const id = eventId(request.params);
      const { baseRevision } = parse(DeleteQuery, request.query);
      await deleteEvent(state.requireService(), id, baseRevision);
      return { ok: true };
    });
  };
}
