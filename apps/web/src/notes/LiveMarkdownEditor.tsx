import { useLayoutEffect, useRef } from "react";
import { EditorState, Prec, Transaction, type Range } from "@codemirror/state";
import { EditorView, ViewPlugin, Decoration, keymap, type ViewUpdate, type DecorationSet } from "@codemirror/view";
import { markdown } from "@codemirror/lang-markdown";
import { syntaxTree } from "@codemirror/language";
import { defaultKeymap, history, historyKeymap, isolateHistory } from "@codemirror/commands";
import { formatSelection, type Format } from "./formatting";
import { FormatSelection } from "./FormatSelection";
import { acceptCompletion, autocompletion, type CompletionContext } from "@codemirror/autocomplete";
import { completableLinkAt, completion, headingNoteProblem, headingSuggestions, noteSuggestions } from "./wikilinks";
import { api } from "../api";
import type { NoteView } from "@nexus/schema";

const marks = new Set(["HeaderMark", "EmphasisMark", "CodeMark"]);
function presentation(view: EditorView): DecorationSet {
  const ranges: Range<Decoration>[] = [];
  const selected = view.state.selection.ranges.map(r => ({
    from: view.state.doc.lineAt(r.from).from, to: view.state.doc.lineAt(r.to).to,
  }));
  for (const { from, to } of view.visibleRanges) {
    syntaxTree(view.state).iterate({ from, to, enter(node) {
      const kind = node.name;
      if (marks.has(kind) && !selected.some(r => r.from <= node.to && r.to >= node.from)) {
        ranges.push(Decoration.replace({}).range(node.from, node.to));
      } else if (/^ATXHeading[1-6]$/.test(kind)) {
        ranges.push(Decoration.line({ class: "live-heading" }).range(view.state.doc.lineAt(node.from).from));
      } else if (kind === "StrongEmphasis" || kind === "Emphasis") {
        ranges.push(Decoration.mark({ class: kind === "Emphasis" ? "live-em" : "live-strong" }).range(node.from, node.to));
      }
    } });
  }
  return Decoration.set(ranges, true);
}
const livePresentation = ViewPlugin.fromClass(class {
  decorations: DecorationSet;
  constructor(view: EditorView) { this.decorations = presentation(view); }
  update(u: ViewUpdate) {
    if (u.docChanged || u.selectionSet || u.viewportChanged || syntaxTree(u.startState) !== syntaxTree(u.state)) this.decorations = presentation(u.view);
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
      markdown(), history(), livePresentation, EditorView.lineWrapping,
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
  return <><FormatSelection apply={format} /><div className="live-markdown" ref={host} /></>;
}
