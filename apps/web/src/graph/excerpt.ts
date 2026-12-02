// The opening words of a note as plain text, for the graph's side panel (after Obsidian's page
// preview on hover). Pure, so it is tested without a browser.
import { frontMatterEnd } from "@nexus/markdown";

/** About this many characters, cut at a word. */
const LENGTH = 280;

export function excerpt(markdown: string, length = LENGTH): string {
  let lines = markdown.replace(/^﻿/, "").split(/\r?\n/);
  lines = lines.slice(frontMatterEnd(lines) + 1);
  // The title is shown above the excerpt already.
  const title = lines.findIndex((l) => l.trim() !== "");
  if (title >= 0 && /^ {0,3}# /.test(lines[title]!)) lines = lines.slice(title + 1);
  let fenced = false;
  const text = lines.flatMap((line) => {
    if (/^ {0,3}(```|~~~)/.test(line)) { fenced = !fenced; return []; }
    if (fenced || /^ {0,3}([-*_])(?: *\1){2,} *$/.test(line) || /^\s*\|?\s*:?-{3,}/.test(line)) return [];
    return [line
      .replace(/^ {0,3}#{1,6}\s+/, "")
      .replace(/^\s*>\s?/, "")
      .replace(/^\s*(?:[-*+]|\d{1,9}[.)])\s+(?:\[.\]\s+)?/, "")
      .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
      .replace(/\[\[([^\]|#]+)(?:#[^\]|]*)?\|([^\]]+)\]\]/g, "$2")
      .replace(/\[\[([^\]|#]+)(?:#([^\]|]+))?\]\]/g, (_m, name: string, heading?: string) => (heading ? `${name} › ${heading}` : name))
      .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
      .replace(/(\*\*|__|~~|\*|_|`)(.+?)\1/g, "$2")
      .replace(/\|/g, " ")];
  }).join(" ").replace(/\s+/g, " ").trim();
  if (text.length <= length) return text;
  const cut = text.slice(0, length);
  const space = cut.lastIndexOf(" ");
  return `${(space > length * 0.6 ? cut.slice(0, space) : cut).replace(/[\s,;:.–-]+$/, "")}…`;
}
