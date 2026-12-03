import { createHash } from "node:crypto";
import { addDays, isRealDate, localDateOf, localTimeOf, zonedTimeToUtcChecked, type TelegramPeer } from "@nexus/schema";
import { uuidToULID } from "ulid";
import { jobsFor } from "../agent-jobs/routes";
import { workerFor } from "../agent-runtime/routes";
import { readAgentProfiles } from "../agents";
import { ConversationStore } from "../ask/conversations";
import type { Connection, ConnectionsStore } from "../connections/store";
import { NexusError } from "../errors";
import { clock } from "../scheduler";
import type { AppState } from "../state";
import type { WorkspaceService } from "../workspace/service";
import { ChannelError, type ChannelTransport, type ChannelUpdate } from "./adapter";

const changed = () => new NexusError("CONFLICT", "This private chat binding changed.");

function requestId(platform: ConnectionsStore["platform"], connection: string, external: number | string) {
  const hash = createHash("sha256").update(`${platform}\0${connection}\0${external}`).digest("hex");
  return uuidToULID(`${hash.slice(0, 8)}-${hash.slice(8, 12)}-${hash.slice(12, 16)}-${hash.slice(16, 20)}-${hash.slice(20, 32)}`);
}

function parseReminder(text: string, sentAt: number, zone: string) {
  const explicit = /^\/remind\s+(\d{4}-\d{2}-\d{2})\s+([01]\d|2[0-3]):([0-5]\d)\s+(.+)$/i.exec(text);
  const relative = /^(?:remind me(?: to (.+?))?\s+)?tomorrow at (\d{1,2})(?::([0-5]\d))?\s*(am|pm)(?:\s+to\s+(.+))?\s*[.!]?$/i.exec(text);
  if (!explicit && !relative) return null;
  const hour = relative ? Number(relative[2]) : Number(explicit![2]);
  if (relative && (hour < 1 || hour > 12 || (relative[1] && relative[5]))) return null;
  const date = relative ? addDays(localDateOf(new Date(sentAt * 1000), zone), 1) : explicit![1]!;
  if (!isRealDate(date)) return null;
  const normalHour = relative ? (hour % 12) + (relative[4]?.toLowerCase() === "pm" ? 12 : 0) : hour;
  const time = `${String(normalHour).padStart(2, "0")}:${relative?.[3] ?? explicit?.[3] ?? "00"}`;
  const body = (relative?.[1] ?? relative?.[5] ?? explicit?.[4] ?? "Personal reminder").trim().slice(0, 400);
  const { instant, adjustedTo } = zonedTimeToUtcChecked(date, time, zone);
  return { date, time: adjustedTo ?? time, zone, instant: instant.toISOString(), body };
}

const humanTime = (instant: string, zone: string) => `${new Intl.DateTimeFormat("en-GB", { dateStyle: "full", timeZone: zone }).format(new Date(instant))}, ${localTimeOf(instant, zone)} (${zone})`;

function stillBound(state: AppState, service: WorkspaceService, db: ConnectionsStore, id: string, peer: TelegramPeer, signal: AbortSignal) {
  const connection = db.current();
  if (signal.aborted || state.service !== service || !connection || connection.id !== id || connection.status !== "ready" || db.peer(id)?.generation !== peer.generation) throw changed();
  return connection;
}

export async function dispatchChannel(state: AppState, service: WorkspaceService, db: ConnectionsStore, connection: Connection, transport: ChannelTransport, signal: AbortSignal) {
  const { id } = connection;
  const peer = db.peer(id);
  if (!peer) return;
  const remote = db.outbox();
  const guard = () => stillBound(state, service, db, id, peer, signal);
  for (const input of remote.inbox(id)) {
    const active = guard();
    const update = input.update;
    if (update.senderId !== peer.senderId || update.chatId !== peer.chatId) { remote.markInput(id, input.id, "settled"); continue; }
    if (update.kind === "callback") {
      await confirm(state, service, db, active, peer, update, guard);
      if (update.callbackId && !signal.aborted) await transport.acknowledge?.(update.callbackId, signal);
      remote.markInput(id, input.id, "settled");
      continue;
    }
    const worker = workerFor(state);
    const store = await worker.openStore(false);
    const binding = store?.binding(service);
    guard();
    if (!store || !binding) throw changed();
    const key = requestId(db.platform, id, input.id);
    const known = store.byRequest(binding, key);
    if (known) {
      remote.setSession(id, known.conversationId);
      remote.markInput(id, input.id, "running", known.runId);
      if (known.status === "queued" || known.status === "running") continue;
      const conversation = await new ConversationStore(service).get(known.conversationId);
      guard();
      const answer = conversation.messages.find(message => message.runId === known.runId && message.role === "assistant");
      const draft = remote.draftForInput(id, input.id);
      if (draft && draft.state === "pending" && active.preferences.reminders && Date.parse(draft.expiresAt) > clock.now().getTime()) {
        remote.enqueue(id, peer, `update:${input.id}`, "confirmation", answer?.text ?? "Open Nexus to inspect the reminder.", { button: draft.id, runId: known.runId, conversationId: known.conversationId });
      } else if (active.preferences.replies) {
        remote.enqueue(id, peer, `update:${input.id}`, "reply", answer?.text ?? "Nexus could not finish this message. Open the conversation for details.", { runId: known.runId, conversationId: known.conversationId });
      }
      remote.markInput(id, input.id, "settled");
      continue;
    }
    const text = update.text?.trim();
    if (!text || update.sentAt === undefined || clock.now().getTime() - update.sentAt * 1000 > 86_400_000) { remote.markInput(id, input.id, "settled"); continue; }
    let reply: string | undefined;
    const reminder = parseReminder(text, update.sentAt, service.manifest.timeZone);
    if (reminder) {
      if (!active.preferences.reminders) reply = "Enable personal reminders for this private chat in Nexus first.";
      else if (Date.parse(reminder.instant) <= clock.now().getTime()) reply = "That reminder time has passed. Choose a new time.";
      else {
        remote.draft(id, input.id, { ...reminder, generation: peer.generation,
          expiresAt: new Date(Math.min(Date.parse(reminder.instant), clock.now().getTime() + 600_000)).toISOString() });
        reply = `Confirm your private reminder for ${humanTime(reminder.instant, reminder.zone)}.\n\n${reminder.body}`;
      }
    } else if (/^(?:\/remind\b|remind\b)/i.test(text)) reply = "Choose a clear time, for example “Remind me tomorrow at 3 pm to check the lanterns”.";
    else if (/\b(?:send|message|tell|notify|forward)\b/i.test(text)) reply = "This chat can only receive replies and reminders for you. Open Nexus to review a message for another recipient.";
    if (!active.preferences.replies && !reminder) { remote.markInput(id, input.id, "settled"); continue; }
    const agent = (await readAgentProfiles(service)).find(item => item.id === active.agentId);
    guard();
    if (!agent) { remote.markInput(id, input.id, "settled"); continue; }
    try {
      const run = await worker.admit({ workspaceId: service.manifest.workspaceId, workspaceRoot: service.root, requestId: key,
        agentId: agent.id, agentRevision: agent.revision, conversationId: remote.session(id) ?? undefined, question: text }, undefined, { guard, reply, platform: db.platform });
      guard();
      remote.setSession(id, run.conversationId);
      remote.markInput(id, input.id, "running", run.runId);
      if (active.preferences.progress && !reminder) remote.enqueue(id, peer, `progress:${run.runId}`, "progress", "Nexus started your request.", { runId: run.runId, conversationId: run.conversationId });
    } catch (error) {
      guard();
      if (error instanceof NexusError && error.code === "CONFLICT") continue;
      if (active.preferences.replies) remote.enqueue(id, peer, `update:${input.id}`, "reply", "Nexus could not start this request. Check the selected agent in Nexus.");
      remote.markInput(id, input.id, "settled");
    }
  }

  const active = guard();
  for (const slot of remote.completedJobs(id, peer.generation)) {
    if (slot.runId && slot.conversationId && active.preferences.briefs) {
      const conversation = await new ConversationStore(service).get(slot.conversationId).catch(() => null);
      guard();
      const count = conversation?.messages.find(item => item.runId === slot.runId && item.role === "assistant")?.agentSources?.length ?? 0;
      remote.enqueue(id, peer, `job:${slot.id}`, "briefs", `Your morning brief is ready in Nexus. ${count} cited workspace ${count === 1 ? "record" : "records"}. Open its saved report for the details.`, slot);
    }
    if (!slot.runId && active.preferences.reminders) remote.enqueue(id, peer, `job:${slot.id}`, "reminders", `Reminder: ${slot.detail ?? "Open Nexus for your reminder."}`, slot);
    if (slot.runId ? !active.preferences.briefs : !active.preferences.reminders) remote.enqueue(id, peer, `job:${slot.id}`, slot.runId ? "briefs" : "reminders", "", slot, "cancelled");
  }

  for (const item of remote.pending(id)) {
    const live = guard();
    if (!remote.claim(item.id)) continue;
    const permitted = item.generation === peer.generation && (item.kind === "confirmation" ? live.preferences.reminders : item.kind === "reply" ? live.preferences.replies : live.preferences[item.kind]);
    if (!permitted) { remote.settle(item.id, "cancelled"); continue; }
    try {
      const providerId = await transport.send(peer.chatId, item.body, item.button, signal);
      remote.settle(item.id, "delivered", providerId);
    } catch (error) {
      if (error instanceof ChannelError && error.status === 429 && item.attempts < 4) {
        const next = new Date(clock.now().getTime() + Math.min(60, Math.max(1, error.retrySeconds ?? 2)) * 1000).toISOString();
        remote.settle(item.id, "pending", null, next);
      } else {
        const unknown = !(error instanceof ChannelError) || error.status === 0 || error.status >= 500 || error.status === 200;
        remote.settle(item.id, unknown ? "outcome_unknown" : "failed");
      }
    }
    state.publish({ type: `${db.platform}.delivery.updated` });
  }
}

async function confirm(state: AppState, service: WorkspaceService, db: ConnectionsStore, connection: Connection, peer: TelegramPeer, update: ChannelUpdate, guard: () => Connection) {
  if (!connection.preferences.reminders || !update.text || !/^tdr_[0-7][0-9A-HJKMNP-TV-Z]{25}$/.test(update.text)) return;
  const remote = db.outbox();
  const draft = remote.getDraft(connection.id, update.text);
  if (!draft || draft.generation !== peer.generation || draft.state === "confirmed") return;
  if (Date.parse(draft.expiresAt) <= clock.now().getTime() || service.manifest.timeZone !== draft.zone) {
    remote.enqueue(connection.id, peer, `confirmation:${draft.id}:expired`, "confirmation", "This reminder preview expired. Choose a new time.");
    return;
  }
  if (draft.state === "pending") remote.draftState(connection.id, draft, "processing");
  guard();
  await jobsFor(state).configure(service, { name: "Personal reminder", kind: "reminder", agentId: null, prompt: draft.body, destination: db.platform,
    recurrence: { type: "once", date: draft.date }, time: draft.time, timeZone: draft.zone, enabled: true, baseRevision: null }, undefined,
    { id: draft.jobId, connectionId: connection.id, peer });
  remote.confirmDraft(connection.id, peer, draft, `Reminder saved for ${humanTime(draft.instant, draft.zone)}.`);
}
