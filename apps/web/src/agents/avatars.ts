// The agent avatars (Will, 3 December 2026; DEC-069): one hooded character in twelve colours, drawn
// for Nexus with ChatGPT and kept here as 256-pixel WebP. An agent that has no avatar of its own
// shows the one its ID picks, so it looks the same on every visit until someone chooses.
import { AGENT_AVATARS, type AgentAvatar, type AgentProfile } from "@nexus/schema";
import amber from "./avatars/amber.webp";
import blue from "./avatars/blue.webp";
import indigo from "./avatars/indigo.webp";
import leafGreen from "./avatars/leaf-green.webp";
import lime from "./avatars/lime.webp";
import orange from "./avatars/orange.webp";
import red from "./avatars/red.webp";
import rosePink from "./avatars/rose-pink.webp";
import skyBlue from "./avatars/sky-blue.webp";
import slate from "./avatars/slate.webp";
import teal from "./avatars/teal.webp";
import violet from "./avatars/violet.webp";

export const AVATAR_SRC: Record<AgentAvatar, string> = {
  red, orange, amber, lime, "leaf-green": leafGreen, teal, "sky-blue": skyBlue, blue, indigo, violet, "rose-pink": rosePink, slate,
};

export const AVATAR_LABEL: Record<AgentAvatar, string> = {
  red: "Red", orange: "Orange", amber: "Amber", lime: "Lime", "leaf-green": "Leaf green", teal: "Teal",
  "sky-blue": "Sky blue", blue: "Blue", indigo: "Indigo", violet: "Violet", "rose-pink": "Rose pink", slate: "Slate",
};

type AvatarOwner = Pick<AgentProfile, "id" | "avatar">;

/** The avatar an agent's ID picks: the same one every time. */
export function avatarFromId(id: string): AgentAvatar {
  let hash = 0;
  for (const char of id) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return AGENT_AVATARS[hash % AGENT_AVATARS.length]!;
}

export const avatarOf = (agent: AvatarOwner): AgentAvatar => agent.avatar ?? avatarFromId(agent.id);

/** A new agent's first offer: the first avatar, in the picker's order, that no agent shows yet. */
export function suggestAvatar(agents: readonly AvatarOwner[]): AgentAvatar {
  const shown = new Set(agents.map(avatarOf));
  return AGENT_AVATARS.find((avatar) => !shown.has(avatar)) ?? AGENT_AVATARS[agents.length % AGENT_AVATARS.length]!;
}
