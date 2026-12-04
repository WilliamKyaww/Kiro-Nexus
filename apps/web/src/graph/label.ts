// A node's label in the graph drawing (DEC-135): a long title is cut at a word boundary, so a label
// never stops part-way through a word ("Personal agent platform…", not "Personal agent platform i…").
// Pure, so it is tested in Node.

/** The longest label drawn in full, in characters. */
export const LABEL_MAX = 28;

export function graphLabel(text: string, max = LABEL_MAX): string {
  if (text.length <= max) return text;
  let cut = text.slice(0, max - 1);
  const space = cut.lastIndexOf(" ");
  // A word boundary in the second half; otherwise one very long word is cut where it must be.
  if (space >= max / 2) cut = cut.slice(0, space);
  return `${cut.replace(/[\s,;:.–—-]+$/u, "")}…`;
}
