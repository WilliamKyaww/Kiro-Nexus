import type { AgentProfile } from "@nexus/schema";
import { AVATAR_SRC, avatarOf } from "./avatars";

/** An agent's avatar (DEC-069). It always sits beside the agent's name, so the image itself is decorative. */
export function AgentAvatar({ agent, size = 40 }: { agent: Pick<AgentProfile, "id" | "avatar">; size?: number }) {
  const avatar = avatarOf(agent);
  return <img className="agent-avatar" src={AVATAR_SRC[avatar]} alt="" width={size} height={size} draggable={false} data-avatar={avatar} />;
}
