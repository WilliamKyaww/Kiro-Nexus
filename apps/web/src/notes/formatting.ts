export const formats = ["Bold", "Italic", "Inline code", "Link", "Paragraph", "Heading 1", "Heading 2", "Heading 3", "Heading 4", "Heading 5", "Heading 6", "Bullet list", "Numbered list", "Task list", "Quote", "Code block"] as const;
export type Format = typeof formats[number];
export interface TextEdit { from: number; to: number; insert: string; start: number; end: number }
export function formatSelection(text: string, from: number, to: number, format: Format, url = ""): TextEdit {
  let selected = text.slice(from, to);
  const edit = (insert: string, start = from, end = from + insert.length) => ({ from, to, insert, start, end });
  if (format === "Link") {
    const target = url.replace(/[\s()<>]/g, c => "%" + c.charCodeAt(0).toString(16).toUpperCase());
    const label = selected.replace(/[\[\]\\]/g, "\\$&");
    return edit("[" + label + "](" + target + ")", from + 1, from + 1 + label.length);
  }
  if (format === "Bold" || format === "Italic" || format === "Inline code") {
    const longest = (selected.match(/`+/g) ?? []).reduce((n, run) => Math.max(n, run.length), 0);
    const mark = format === "Bold" ? "**" : format === "Italic" ? "*" : "`".repeat(longest + 1);
    const pad = format === "Inline code" && /^`|`$/.test(selected) ? " " : "";
    return edit(mark + pad + selected + pad + mark, from + mark.length + pad.length, from + mark.length + pad.length + selected.length);
  }
  const last = to > from && text[to - 1] === "\n" ? to - 1 : to;
  from = from === 0 ? 0 : text.lastIndexOf("\n", from - 1) + 1;
  to = text.indexOf("\n", last);
  if (to < 0) to = text.length;
  selected = text.slice(from, to);
  if (format === "Code block") {
    const fence = "`".repeat((selected.match(/`+/g) ?? []).reduce((n, run) => Math.max(n, run.length + 1), 3));
    return edit(fence + "\n" + selected + "\n" + fence);
  }
  const block = selected.split("\n").map((line, i) => {
    const [, indent = "", content = ""] = /^(\s*)(.*)$/.exec(line) ?? [];
    const clean = content.replace(/^(?:#{1,6}\s+|[-*+]\s+(?:\[[ xX]\]\s+)?|\d+[.)]\s+|>\s?)/, "");
    const prefix = format.startsWith("Heading") ? "#".repeat(Number(format.slice(-1))) + " " :
      format === "Bullet list" ? "- " : format === "Numbered list" ? (i + 1) + ". " :
      format === "Task list" ? "- [ ] " : format === "Quote" ? "> " : "";
    return indent + prefix + clean;
  }).join("\n");
  return edit(block);
}
