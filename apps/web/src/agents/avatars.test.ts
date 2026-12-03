// The agent avatars (DEC-069): every colour has its picture and name, an agent's ID always picks the
// same one, and a new agent is offered one that no agent shows yet.
import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";
import { AGENT_AVATARS } from "@nexus/schema";
import { AVATAR_LABEL, avatarFromId, avatarOf, suggestAvatar } from "./avatars";

const id = (n: number) => `agent_01KBD2Z7Q3M8R4K7Y2C9X5V6${String(n).padStart(2, "0")}`;

describe("agent avatars", () => {
  it("ship every colour as a small WebP with a name", async () => {
    for (const avatar of AGENT_AVATARS) {
      const bytes = await readFile(new URL(`./avatars/${avatar}.webp`, import.meta.url));
      expect(bytes.subarray(0, 4).toString("ascii")).toBe("RIFF");
      expect(bytes.subarray(8, 12).toString("ascii")).toBe("WEBP");
      expect(bytes.length).toBeLessThan(16_000);
      expect(AVATAR_LABEL[avatar]).toMatch(/^[A-Z][a-z]+( [a-z]+)?$/);
    }
  });

  it("show the chosen avatar, or the same one for the same ID every time", () => {
    expect(avatarOf({ id: id(1), avatar: "teal" })).toBe("teal");
    expect(avatarOf({ id: id(1) })).toBe(avatarFromId(id(1)));
    expect(avatarFromId(id(1))).toBe(avatarFromId(id(1)));
    expect(AGENT_AVATARS).toContain(avatarFromId(id(2)));
    // Different IDs spread over the colours rather than landing on one.
    expect(new Set(Array.from({ length: 40 }, (_, n) => avatarFromId(id(n)))).size).toBeGreaterThan(6);
  });

  it("offer a new agent the first colour nobody shows, then go round again", () => {
    expect(suggestAvatar([])).toBe("red");
    expect(suggestAvatar([{ id: id(1), avatar: "red" }, { id: id(2), avatar: "amber" }])).toBe("orange");
    const everyone = AGENT_AVATARS.map((avatar, n) => ({ id: id(n), avatar }));
    expect(suggestAvatar(everyone)).toBe(AGENT_AVATARS[0]);
  });
});
