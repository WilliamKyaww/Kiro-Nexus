// The Telegram and Discord marks, as each company publishes them on its own brand page
// (docs/licences.md, DEC-114). They sit beside the service's name to say where a connection goes,
// and are never edited or recoloured: Telegram asks that people understand Nexus does not
// represent it, and Discord that its logo is not changed.
import type { MessagingPlatform } from "@nexus/schema";
import discord from "../assets/brands/discord.svg";
import telegram from "../assets/brands/telegram.svg";

const MARKS: Record<MessagingPlatform, string> = { telegram, discord };

export function PlatformMark({ platform, size = 18 }: { platform: MessagingPlatform; size?: number }) {
  return <img className="platform-mark" src={MARKS[platform]} alt="" width={size} height={size} draggable={false} />;
}
