// "Try in Chat": Ask answers only from notes and issues it can cite, so a question about projects,
// the calendar or the timetable can end in "Not enough evidence". Chat can read those once the
// user allows it, so this asks the same question again in Chat, in the same conversation (DEC-055).
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "../api";
import { ErrorNote } from "../components/ErrorNote";
import { Icon } from "../components/Icon";
import { setChatPrefs, useChatPrefs } from "./chatPrefs";

export function TryInChat({ conversationId, question }: { conversationId: string; question: string }) {
  const client = useQueryClient();
  const prefs = useChatPrefs();
  const ask = useMutation({
    mutationFn: () => api.post(`/conversations/${encodeURIComponent(conversationId)}/ask`, { question, mode: "chat", route: prefs.route }),
    onSuccess: () => { setChatPrefs({ mode: "chat" }); void client.invalidateQueries({ queryKey: ["conversation", conversationId] }); },
  });
  return (
    <div className="try-in-chat">
      <button type="button" className="btn btn-sm" disabled={ask.isPending} onClick={() => ask.mutate()}>
        <Icon name="chat" />{ask.isPending ? "Asking in Chat…" : "Try in Chat"}
      </button>
      <span className="muted">Chat can also read your projects, calendar and timetable, once you allow it.</span>
      {ask.error ? <ErrorNote error={ask.error} /> : null}
    </div>
  );
}
