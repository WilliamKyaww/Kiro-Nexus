// The assignee's initial and colour (wireframe features, Requirement 10.3). The colour depends
// only on the name: a stable hash picks one of the six `--avatar-1` to `--avatar-6` colours at
// the top of issues.css, each of which passes 4.5:1 for its white letter (avatar.test.ts).
export const AVATAR_COLOURS = 6;

/** 1 to 6, the same for the same name on every machine (FNV-1a over its UTF-16 code units). */
export function avatarColour(name: string): number {
  let h = 0x811c9dc5;
  for (const c of name.trim()) {
    for (let i = 0; i < c.length; i++) {
      h ^= c.charCodeAt(i);
      h = Math.imul(h, 0x01000193) >>> 0;
    }
  }
  return (h % AVATAR_COLOURS) + 1;
}

/** The first letter of the name, in capitals ("hein" gives "H"); "?" for an empty name. */
export function initialOf(name: string): string {
  const first = [...name.trim()][0];
  return first ? first.toLocaleUpperCase("en-GB") : "?";
}
