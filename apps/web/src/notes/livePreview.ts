// More of the live preview (Will, 3 December, DEC-123), as Manuscript shows a note: GitHub
// addresses as the GitHub mark and a short name, and GitHub-flavoured tables as tables while the
// cursor is elsewhere. Moving the cursor onto either shows the Markdown again.
import { StateField, type EditorState, type Range } from "@codemirror/state";
import { Decoration, EditorView, WidgetType, type DecorationSet } from "@codemirror/view";
import { syntaxTree } from "@codemirror/language";
import githubMark from "../assets/brands/github.svg";
import { githubLabel } from "./github";

/** GitHub's own mark, unchanged; dark themes show it in white (GitHub's logo terms, DEC-123). */
function markImage() {
  const img = document.createElement("img");
  img.className = "gh-mark";
  img.src = githubMark;
  img.alt = "";
  img.width = 14;
  img.height = 14;
  img.draggable = false;
  return img;
}

/** Ctrl or Cmd and a click opens the address; a plain click puts the cursor there to edit it. */
function opensOnModifiedClick(el: HTMLElement, url: string) {
  el.addEventListener("mousedown", (event) => {
    if (!(event.ctrlKey || event.metaKey) || event.button !== 0) return;
    event.preventDefault();
    window.open(url, "_blank", "noopener,noreferrer");
  });
}

/** A bare GitHub address: the mark and its short name. */
export class GitHubChip extends WidgetType {
  constructor(readonly url: string, readonly label: string) { super(); }
  override eq(other: GitHubChip) { return other.url === this.url && other.label === this.label; }
  toDOM() {
    const chip = document.createElement("span");
    chip.className = "live-gh";
    chip.title = `${this.url}\nCtrl+click to open`;
    const name = document.createElement("strong");
    name.textContent = this.label;
    chip.append(markImage(), name);
    opensOnModifiedClick(chip, this.url);
    return chip;
  }
  override ignoreEvent(event: Event) { return event instanceof MouseEvent && (event.ctrlKey || event.metaKey); }
}

/** The mark before a GitHub link's own label, [label](https://github.com/…). */
export class GitHubMarkWidget extends WidgetType {
  override eq() { return true; }
  toDOM() { const img = markImage(); img.classList.add("live-gh-mark"); return img; }
}

/** A table row's cells, as GitHub reads them: outer pipes optional, \| a pipe in a cell. */
export function tableCells(line: string): string[] {
  let text = line.trim();
  if (text.startsWith("|")) text = text.slice(1);
  if (text.endsWith("|") && !text.endsWith("\\|")) text = text.slice(0, -1);
  const cells: string[] = [];
  let cell = "";
  for (let i = 0; i < text.length; i++) {
    if (text[i] === "\\" && text[i + 1] === "|") { cell += "|"; i++; }
    else if (text[i] === "|") { cells.push(cell.trim()); cell = ""; }
    else cell += text[i];
  }
  cells.push(cell.trim());
  return cells;
}

export type Align = "left" | "center" | "right" | null;
/** Each column's alignment, from the delimiter row (:---, :---:, ---:). */
export function tableAligns(delimiter: string): Align[] {
  return tableCells(delimiter).map((cell) => {
    const left = cell.startsWith(":"), right = cell.endsWith(":");
    return left && right ? "center" : right ? "right" : left ? "left" : null;
  });
}

// A cell's inline Markdown, enough to read it: strong, emphasis, code, strikethrough, note and
// web links, and bare addresses. Built as elements, never as HTML.
const INLINE = /(\*\*|__)(.+?)\1|(\*|_)(.+?)\3|`([^`]+)`|~~(.+?)~~|\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|([^\]]+))?\]\]|\[([^\]]+)\]\(([^)\s]+)[^)]*\)|(https?:\/\/[^\s<|]+)/g;
function inline(text: string, into: HTMLElement) {
  let last = 0;
  for (const m of text.matchAll(INLINE)) {
    if (m.index > last) into.append(text.slice(last, m.index));
    let el: HTMLElement;
    if (m[2] !== undefined) { el = document.createElement("strong"); inline(m[2], el); }
    else if (m[4] !== undefined) { el = document.createElement("em"); inline(m[4], el); }
    else if (m[5] !== undefined) { el = document.createElement("code"); el.className = "live-code"; el.textContent = m[5]; }
    else if (m[6] !== undefined) { el = document.createElement("del"); inline(m[6], el); }
    else if (m[7] !== undefined) { el = document.createElement("span"); el.className = "live-link"; el.textContent = (m[8] ?? m[7]).trim(); }
    else if (m[9] !== undefined) {
      el = document.createElement("span");
      el.className = "live-link";
      if (githubLabel(m[10]!)) el.append(markImage());
      inline(m[9], el);
    } else {
      const url = m[11]!, label = githubLabel(url);
      el = label ? new GitHubChip(url, label).toDOM() : Object.assign(document.createElement("span"), { className: "live-link", textContent: url });
    }
    into.append(el);
    last = m.index + m[0].length;
  }
  if (last < text.length) into.append(text.slice(last));
}

/** A table drawn from its Markdown; a click puts the cursor in it, which shows the Markdown. */
export class TableWidget extends WidgetType {
  constructor(readonly source: string) { super(); }
  override eq(other: TableWidget) { return other.source === this.source; }
  toDOM() {
    const lines = this.source.split("\n").filter((line) => line.trim());
    const head = tableCells(lines[0] ?? "");
    const aligns = tableAligns(lines[1] ?? "");
    const wrap = document.createElement("div");
    wrap.className = "live-table";
    const table = document.createElement("table");
    const headRow = table.createTHead().insertRow();
    head.forEach((cell, i) => {
      const th = document.createElement("th");
      if (aligns[i]) th.style.textAlign = aligns[i]!;
      inline(cell, th);
      headRow.append(th);
    });
    const body = table.createTBody();
    for (const line of lines.slice(2)) {
      const cells = tableCells(line), row = body.insertRow();
      head.forEach((_, i) => {
        const td = row.insertCell();
        if (aligns[i]) td.style.textAlign = aligns[i]!;
        inline(cells[i] ?? "", td);
      });
    }
    wrap.append(table);
    return wrap;
  }
  override ignoreEvent() { return false; }
}

function tableDecorations(state: EditorState): DecorationSet {
  const ranges: Range<Decoration>[] = [];
  const selected = state.selection.ranges.map((r) => ({ from: state.doc.lineAt(r.from).from, to: state.doc.lineAt(r.to).to }));
  syntaxTree(state).iterate({ enter(node) {
    if (node.name === "FencedCode" || node.name === "CodeBlock") return false;
    if (node.name !== "Table") return;
    const from = state.doc.lineAt(node.from).from;
    const end = state.doc.lineAt(node.to);
    const to = end.from === node.to && node.to > node.from ? state.doc.lineAt(node.to - 1).to : end.to;
    if (!selected.some((r) => r.from <= to && r.to >= from)) {
      ranges.push(Decoration.replace({ widget: new TableWidget(state.sliceDoc(from, to)), block: true }).range(from, to));
    }
    return false;
  } });
  return Decoration.set(ranges, true);
}

/** Tables away from the cursor show as tables. Block widgets must come from state, not a plugin. */
export const liveTables = StateField.define<DecorationSet>({
  create: tableDecorations,
  update(value, tr) {
    return tr.docChanged || tr.selection || syntaxTree(tr.startState) !== syntaxTree(tr.state) ? tableDecorations(tr.state) : value;
  },
  provide: (field) => EditorView.decorations.from(field),
});
