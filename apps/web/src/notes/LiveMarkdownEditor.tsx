import { useLayoutEffect, useRef } from "react";
import { EditorState, Prec, Transaction, type Range } from "@codemirror/state";
import { EditorView, ViewPlugin, Decoration, WidgetType, keymap, type ViewUpdate, type DecorationSet } from "@codemirror/view";
import { markdown, markdownLanguage } from "@codemirror/lang-markdown";
import { syntaxTree } from "@codemirror/language";
import { defaultKeymap, history, historyKeymap, isolateHistory } from "@codemirror/commands";
import { formatSelection, type Format } from "./formatting";
import { FormatSelection } from "./FormatSelection";
import { acceptCompletion, autocompletion, type CompletionContext } from "@codemirror/autocomplete";
import { completableLinkAt, completion, headingNoteProblem, headingSuggestions, noteSuggestions } from "./wikilinks";
import { api } from "../api";
import type { NoteView } from "@nexus/schema";
import { parseWikilinks, tagMatches } from "@nexus/markdown";
import { githubLabel } from "./github";
import { GitHubChip, GitHubMarkWidget, liveTables } from "./livePreview";

const marks = new Set(["HeaderMark", "EmphasisMark", "CodeMark", "StrikethroughMark"]);

// Live preview widgets (nexus-refresh, after Manuscript): away from the cursor a list dash is a
// bullet, a task box is a checkbox that edits the Markdown, and a rule is a line.
class BulletWidget extends WidgetType {
  override eq() { return true; }
  toDOM() { const s = document.createElement("span"); s.className = "live-bullet"; s.textContent = "•"; s.setAttribute("aria-hidden", "true"); return s; }
}
class TaskWidget extends WidgetType {
  constructor(readonly checked: boolean, readonly at: number) { super(); }
  override eq(o: TaskWidget) { return o.checked === this.checked && o.at === this.at; }
  toDOM(view: EditorView) {
    const box = document.createElement("input");
    box.type = "checkbox";
    box.className = "live-task";
    box.checked = this.checked;
    box.setAttribute("aria-label", this.checked ? "Done: mark as not done" : "Mark as done");
    box.addEventListener("mousedown", (e) => e.preventDefault());
    box.addEventListener("click", (e) => {
      e.preventDefault();
      view.dispatch({ changes: { from: this.at + 1, to: this.at + 2, insert: this.checked ? " " : "x" }, userEvent: "input.toggle" });
    });
    return box;
  }
  override ignoreEvent() { return true; }
}
class RuleWidget extends WidgetType {
  override eq() { return true; }
  toDOM() { const s = document.createElement("span"); s.className = "live-hr"; s.setAttribute("aria-hidden", "true"); return s; }
}

function presentation(view: EditorView): DecorationSet {
  const ranges: Range<Decoration>[] = [];
  const tree = syntaxTree(view.state);
  const selected = view.hasFocus ? view.state.selection.ranges.map(r => ({
    from: view.state.doc.lineAt(r.from).from, to: view.state.doc.lineAt(r.to).to,
  })) : [];
  const active = (from: number, to: number) => selected.some(r => r.from <= to && r.to >= from);
  // The cursor itself on or next to a mark (not just its line): the mark shows as Markdown.
  const touched = (from: number, to: number) => view.hasFocus && view.state.selection.ranges.some(r => r.from <= to && r.to >= from);
  const insideCodeOrLink = (at: number) => {
    for (let inner = tree.resolveInner(at, 1); ; inner = inner.parent) {
      if (inner.name === "InlineCode" || inner.name === "Link" || inner.name === "URL") return true;
      if (!inner.parent) return false;
    }
  };
  // #tags (after Obsidian) show as tinted pills, as in the preview.
  const markTags = (from: number, to: number) => {
    for (const t of tagMatches(view.state.sliceDoc(from, to))) {
      const start = from + t.index;
      if (!insideCodeOrLink(start + 1)) ranges.push(Decoration.mark({ class: "live-tag" }).range(start, start + t.raw.length));
    }
  };
  for (const { from, to } of view.visibleRanges) {
    tree.iterate({ from, to, enter(node) {
      const kind = node.name;
      if ((kind === "FencedCode" || kind === "CodeBlock")) return false;
      if (marks.has(kind) && !active(node.from, node.to)) {
        const space = kind === "HeaderMark" && view.state.sliceDoc(node.to, node.to + 1) === " " ? 1 : 0;
        ranges.push(Decoration.replace({}).range(node.from, node.to + space));
      } else if (/^ATXHeading[1-6]$/.test(kind)) {
        ranges.push(Decoration.line({ class: "live-heading live-h" + kind.at(-1) }).range(view.state.doc.lineAt(node.from).from));
        markTags(node.from, node.to);
      } else if (kind === "StrongEmphasis" || kind === "Emphasis") {
        ranges.push(Decoration.mark({ class: kind === "Emphasis" ? "live-em" : "live-strong" }).range(node.from, node.to));
      } else if (kind === "ListMark") {
        const text = view.state.sliceDoc(node.from, node.to);
        const space = view.state.sliceDoc(node.to, node.to + 1) === " " ? 1 : 0;
        const inTask = node.node.parent?.getChild("Task") != null;
        if (/^[-*+]$/.test(text) && !touched(node.from, node.to + space)) {
          ranges.push(inTask ? Decoration.replace({}).range(node.from, node.to + space)
            : Decoration.replace({ widget: new BulletWidget() }).range(node.from, node.to + space));
        }
      } else if (kind === "TaskMarker") {
        const checked = /x/i.test(view.state.sliceDoc(node.from, node.to));
        if (!touched(node.from, node.to)) {
          const space = view.state.sliceDoc(node.to, node.to + 1) === " " ? 1 : 0;
          ranges.push(Decoration.replace({ widget: new TaskWidget(checked, node.from) }).range(node.from, node.to + space));
        }
        if (checked) ranges.push(Decoration.line({ class: "live-task-done" }).range(view.state.doc.lineAt(node.from).from));
      } else if (kind === "QuoteMark") {
        ranges.push(Decoration.line({ class: "live-quote" }).range(view.state.doc.lineAt(node.from).from));
        if (!active(node.from, node.to)) {
          const space = view.state.sliceDoc(node.to, node.to + 1) === " " ? 1 : 0;
          ranges.push(Decoration.replace({}).range(node.from, node.to + space));
        }
      } else if (kind === "HorizontalRule") {
        if (!active(node.from, node.to)) ranges.push(Decoration.replace({ widget: new RuleWidget() }).range(node.from, node.to));
      } else if (kind === "Link") {
        ranges.push(Decoration.mark({ class: "live-link" }).range(node.from, node.to));
        // Away from the cursor a link shows its label only: [label](url) reads as label.
        const close = node.node.getChildren("LinkMark").find((m) => view.state.sliceDoc(m.from, m.to) === "]");
        if (close && view.state.sliceDoc(node.from, node.from + 1) === "[" && !active(node.from, node.to)) {
          // A link to GitHub is led by GitHub's mark (DEC-123).
          const target = node.node.getChild("URL");
          const github = target ? githubLabel(view.state.sliceDoc(target.from, target.to)) : null;
          ranges.push((github ? Decoration.replace({ widget: new GitHubMarkWidget() }) : Decoration.replace({})).range(node.from, node.from + 1),
            Decoration.replace({}).range(close.from, node.to));
        }
      } else if (kind === "URL" && !["Link", "Image", "Autolink"].includes(node.node.parent?.name ?? "")) {
        // A bare address (DEC-123): a GitHub one shows as the mark and a short name, as
        // Manuscript's; any other reads as a link.
        const url = view.state.sliceDoc(node.from, node.to);
        const label = githubLabel(url);
        if (label && !active(node.from, node.to)) ranges.push(Decoration.replace({ widget: new GitHubChip(url, label) }).range(node.from, node.to));
        else ranges.push(Decoration.mark({ class: "live-link" }).range(node.from, node.to));
      } else if (kind === "Autolink") {
        const inner = node.node.getChild("URL");
        const url = inner ? view.state.sliceDoc(inner.from, inner.to) : "";
        const label = githubLabel(url);
        if (label && !active(node.from, node.to)) {
          ranges.push(Decoration.replace({ widget: new GitHubChip(url, label) }).range(node.from, node.to));
          return false;
        }
      } else if (kind === "InlineCode") {
        ranges.push(Decoration.mark({ class: "live-code" }).range(node.from, node.to));
      } else if (kind === "Strikethrough") {
        ranges.push(Decoration.mark({ class: "live-strike" }).range(node.from, node.to));
      } else if (kind === "Paragraph") {
        markTags(node.from, node.to);
        for (const link of parseWikilinks(view.state.sliceDoc(node.from, node.to))) {
          const start = node.from + link.index, end = start + link.raw.length;
          let insideCodeOrLink = false;
          for (let inner = tree.resolveInner(start + 1, 1); ; inner = inner.parent) {
            if (inner.name === "InlineCode" || inner.name === "Link") { insideCodeOrLink = true; break; }
            if (!inner.parent) break;
          }
          if (insideCodeOrLink || active(start, end)) continue;
          const labelStart = start + (link.alias ? link.raw.indexOf("|") + 1 : 2);
          ranges.push(Decoration.mark({ class: "live-link" }).range(start, end));
          ranges.push(Decoration.replace({}).range(start, labelStart), Decoration.replace({}).range(end - 2, end));
        }
      }
    } });
  }
  return Decoration.set(ranges, true);
}
const livePresentation = ViewPlugin.fromClass(class {
  decorations: DecorationSet;
  constructor(view: EditorView) { this.decorations = presentation(view); }
  update(u: ViewUpdate) {
    if (u.docChanged || u.selectionSet || u.focusChanged || u.viewportChanged || syntaxTree(u.startState) !== syntaxTree(u.state)) this.decorations = presentation(u.view);
  }
}, { decorations: p => p.decorations });

interface Props { value: string; path: string; notes: readonly string[]; onChange: (text: string) => void }
export default function LiveMarkdownEditor(props: Props) {
  const host = useRef<HTMLDivElement>(null);
  const latest = useRef(props);
  const editor = useRef<EditorView | null>(null);
  function format(kind: Format, url?: string) {
    const view = editor.current;
    if (!view) return false;
    const { from, to } = view.state.selection.main;
    const edit = formatSelection(view.state.doc.toString(), from, to, kind, url);
    view.dispatch({ changes: { from: edit.from, to: edit.to, insert: edit.insert }, selection: { anchor: edit.start, head: edit.end },
      annotations: isolateHistory.of("full"), userEvent: "input.format" });
    view.focus(); return true;
  }
  useLayoutEffect(() => { latest.current = props; });
  useLayoutEffect(() => {
    if (!host.current) return;
    const { value, path } = latest.current;
    async function complete(ctx: CompletionContext) {
      const token = completableLinkAt(ctx.state.doc.toString(), ctx.pos);
      if (!token || token.part === "alias") return null;
      const notes = latest.current.notes;
      let candidates = noteSuggestions(token.query, notes);
      if (token.part === "heading") {
        const target = headingNoteProblem(token, notes, path);
        if ("message" in target) return null;
        const note = await api.get<NoteView>("/notes/content?path=" + encodeURIComponent(target.path));
        if (ctx.aborted) return null;
        candidates = headingSuggestions(token.query, note.headings, note.content);
      }
      return { from: token.partStart, filter: false, options: candidates.map(candidate => ({
        label: candidate.label, detail: candidate.detail ?? undefined,
        apply(view: EditorView) {
          const current = completableLinkAt(view.state.doc.toString(), view.state.selection.main.head);
          if (!current) return;
          const e = completion(current, candidate.value);
          view.dispatch({ changes: { from: e.from, to: e.to, insert: e.insert }, selection: { anchor: e.caret }, userEvent: "input.complete" });
        },
      })) };
    }
    const view = new EditorView({ parent: host.current, state: EditorState.create({ doc: value, extensions: [
      markdown({ base: markdownLanguage }), history(), livePresentation, liveTables, EditorView.lineWrapping,
      EditorView.cspNonce.of(document.querySelector<HTMLMetaElement>('meta[name="nexus-style"]')?.nonce ?? ""),
      EditorView.contentAttributes.of({ id: "note-editor", "aria-label": "Markdown for " + path, "aria-describedby": "save-help", spellcheck: "true" }),
      autocompletion({ override: [complete], activateOnTypingDelay: 80, interactionDelay: 0 }),
      Prec.highest(keymap.of([{ key: "Tab", run: acceptCompletion }, { key: "Enter", run: acceptCompletion }])),
      keymap.of([{ key: "Mod-b", run: () => format("Bold") }, { key: "Mod-i", run: () => format("Italic") }, ...historyKeymap, ...defaultKeymap]),
      EditorView.updateListener.of(update => {
        if (update.docChanged && update.state.doc.toString() !== latest.current.value.replace(/\r\n/g, "\n")) latest.current.onChange(update.state.doc.toString());
      }),
    ] }) });
    editor.current = view;
    return () => { editor.current = null; view.destroy(); };
  }, [props.path]);
  useLayoutEffect(() => {
    const view = editor.current;
    const text = props.value.replace(/\r\n/g, "\n");
    if (view && view.state.doc.toString() !== text) view.dispatch({
      changes: { from: 0, to: view.state.doc.length, insert: text }, annotations: Transaction.addToHistory.of(false),
    });
  }, [props.value]);
  return <FormatSelection apply={format} focus={() => editor.current?.focus()} path={props.path}
    selection={() => {
      const view = editor.current;
      if (!view) return "";
      const { from, to } = view.state.selection.main;
      return view.state.sliceDoc(from, to);
    }}
    replace={text => {
      const view = editor.current;
      if (view) view.dispatch(view.state.replaceSelection(text));
    }}
    selectAll={() => {
      const view = editor.current;
      view?.dispatch({ selection: { anchor: 0, head: view.state.doc.length } });
      view?.focus();
    }}>
    <div className="live-markdown" ref={host} />
  </FormatSelection>;
}
