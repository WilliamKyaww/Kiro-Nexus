// Assignee initials (wireframe features, Requirement 10.3): six colours, each 4.5:1 or more for
// its white letter, measured from the custom properties in the token section of styles.css; and
// a colour that depends only on the name.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { AVATAR_COLOURS, avatarColour, initialOf } from "./avatar";

const tokens = readFileSync(new URL("../styles.css", import.meta.url), "utf8");
const css = readFileSync(new URL("./issues.css", import.meta.url), "utf8");
const custom = (name: string) => tokens.match(new RegExp(`--${name}:\\s*(#[0-9a-fA-F]{6})\\s*;`))?.[1] ?? null;
const luminance = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
};
const contrast = (a: string, b: string) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
};

describe("assignee initials", () => {
  it("has six colours, and each passes 4.5:1 with its letter", () => {
    const ink = custom("avatar-ink");
    expect(ink).toBe("#ffffff");
    const colours = Array.from({ length: AVATAR_COLOURS }, (_, i) => custom(`avatar-${i + 1}`));
    expect(colours.every((c) => c !== null)).toBe(true);
    expect(new Set(colours).size).toBe(6);
    for (const c of colours) expect(contrast(c!, ink!), c!).toBeGreaterThanOrEqual(4.5);
  });

  it("keeps every colour of the board and issue styles in the shared tokens", () => {
    expect(css).not.toMatch(/#[0-9a-fA-F]{3,8}\b|rgb\(|hsl\(/);
  });

  it("picks the colour from the name alone, and the initial in capitals", () => {
    expect(avatarColour("Hein")).toBe(avatarColour("Hein"));
    expect(avatarColour(" Hein ")).toBe(avatarColour("Hein"));
    const picked = new Set(["Hein", "Will", "Ada", "Grace", "Linus", "Margaret", "Alan", "Barbara", "Edsger", "Frances"].map(avatarColour));
    expect([...picked].every((c) => c >= 1 && c <= 6)).toBe(true);
    expect(picked.size).toBeGreaterThan(2); // the hash spreads names over the colours
    expect(initialOf("hein")).toBe("H");
    expect(initialOf(" Émile")).toBe("É");
    expect(initialOf("")).toBe("?");
  });
});
