// Where the "Chat beside page" button goes: each page draws <ChatBesidePage /> among its header's
// actions, and the shell's single ChatPanel puts its button there. The side bar holds only pages,
// never a panel toggle; Home and Chat have their own composer, so they draw no slot (Will,
// 2 December).
import { createContext, useContext } from "react";

export const ChatSlotContext = createContext<(el: HTMLElement | null) => void>(() => {});

export function ChatBesidePage() {
  const setSlot = useContext(ChatSlotContext);
  return <span className="chat-slot" ref={setSlot} />;
}
