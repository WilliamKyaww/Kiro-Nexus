import { Icon, type IconName } from "../components/Icon";

export interface ChatExample { icon: IconName; label: string; prompt: string; mode: "ask" | "chat" }

/**
 * Examples under a new chat's composer (Will, 4 December 2026: "in the chat page show example
 * sample questions. Especially the artefact related bit."). The first group makes something:
 * Chat previews a page or a chart the model writes (DEC-055), and a note it drafts waits for
 * Create. The second asks about the open workspace. The words avoid the ones that make a chat
 * turn reach for tools, so the page and the chart stream in as they are written.
 */
export const CHAT_EXAMPLES: Array<{ group: string; items: ChatExample[] }> = [
  { group: "Make something", items: [
    { icon: "poster", label: "A poster to preview", mode: "chat",
      prompt: "Design an HTML poster for a fictional study group, with a title, a time, a place and three topics." },
    { icon: "chart", label: "A chart to preview", mode: "chat",
      prompt: "Draw an HTML bar chart of hours studied: Algorithms 6, Databases 4, Networks 3 and Maths 5, with each bar labelled." },
    { icon: "note", label: "A note to keep", mode: "chat",
      prompt: "Draft a note called Weekly review.md with sections for wins, blockers and next steps." },
  ] },
  { group: "Ask about this workspace", items: [
    { icon: "flag", label: "Recent decisions", mode: "ask",
      prompt: "What are the most recent decisions in my notes, and why were they made?" },
    { icon: "board", label: "Open work", mode: "ask",
      prompt: "Which issues are still open, and which notes do they come from?" },
    { icon: "calendar", label: "What is due", mode: "chat",
      prompt: "What is due this week across my projects, calendar and timetable?" },
  ] },
];

/** A click puts the words in the composer, in the mode that answers them; nothing is sent until Send. */
export function ChatExamples({ onChoose }: { onChoose: (example: ChatExample) => void }) {
  return <div className="chat-examples">
    {CHAT_EXAMPLES.map(({ group, items }) => (
      <section key={group} aria-label={group}>
        <h2>{group}</h2>
        <ul>
          {items.map(item => (
            <li key={item.label}>
              <button type="button" className="chat-example" onClick={() => onChoose(item)}>
                <Icon name={item.icon} /><strong>{item.label}</strong><span>{item.prompt}</span>
              </button>
            </li>
          ))}
        </ul>
      </section>
    ))}
  </div>;
}
