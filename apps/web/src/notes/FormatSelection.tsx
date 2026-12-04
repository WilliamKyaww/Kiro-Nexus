import { useEffect, useRef, useState, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { noteTargetFor } from "@nexus/markdown";
import { ContextAction, ContextActions, ContextSubmenu, menuPoint, type MenuPoint } from "./ContextActions";
import { Icon, type IconName } from "../components/Icon";
import { api, ApiError } from "../api";
import { extractName, formats, quoted, type Format } from "./formatting";
import { notify } from "../shell/actionCards";

const quick = [{ format: "Bold", label: "B" }, { format: "Italic", label: "I" }, { format: "Inline code", label: "{}" }] as const;
// The right-click menu's groups, each led by an icon as Manuscript's (Will, 3 December, DEC-125),
// open beside the menu on hover (DEC-132). Each item has an icon, then its shortcut or the
// Markdown it writes.
const groupIcon = { Format: "bold", Paragraph: "heading", Insert: "insert" } as const satisfies Record<string, IconName>;
const GROUPS: Record<keyof typeof groupIcon, ReadonlyArray<{ format: Format; icon: IconName; hint?: string }>> = {
  Format: [
    { format: "Bold", icon: "bold", hint: "Ctrl+B" }, { format: "Italic", icon: "italic", hint: "Ctrl+I" },
    { format: "Strikethrough", icon: "strike", hint: "~~" }, { format: "Inline code", icon: "code", hint: "`" },
  ],
  Paragraph: [
    { format: "Paragraph", icon: "pilcrow" },
    ...([1, 2, 3, 4, 5, 6] as const).map((n) => ({ format: `Heading ${n}` as Format, icon: "heading" as const, hint: "#".repeat(n) })),
    { format: "Bullet list", icon: "list", hint: "-" }, { format: "Numbered list", icon: "list-ordered", hint: "1." },
    { format: "Task list", icon: "list-task", hint: "- [ ]" }, { format: "Quote", icon: "quote", hint: ">" },
    { format: "Code block", icon: "code-block", hint: "```" },
  ],
  Insert: [
    { format: "Table", icon: "table" }, { format: "Horizontal rule", icon: "minus", hint: "---" }, { format: "Code block", icon: "code-block", hint: "```" },
  ],
};
/** Asks about a passage in the chat beside the page (nexus-refresh, after Manuscript's "Ask AI"). */
const askAbout = (text: string) => window.dispatchEvent(new CustomEvent("nexus:chat-draft", { detail: `About this passage:\n\n> ${text.slice(0, 1200).replace(/\n/g, "\n> ")}\n\n` }));

export function FormatSelection({ apply, focus, selection, replace, selectAll, path, children }: {
  apply: (format: Format, url?: string) => void;
  focus: () => void;
  selection: () => string;
  replace: (text: string) => void;
  selectAll: () => void;
  /** The note being edited, so Extract can put the new note beside it. */
  path?: string;
  children: ReactNode;
}) {
  const client = useQueryClient();
  const [choice, setChoice] = useState<Format>("Bold");
  const [url, setUrl] = useState("");
  const [menu, setMenu] = useState<MenuPoint | null>(null);
  const [group, setGroup] = useState<"Format" | "Paragraph" | "Insert" | null>(null);
  // The selection when the menu opened: what Search, Extract and Ask work on.
  const [selected, setSelected] = useState("");
  const [floating, setFloating] = useState<{ left: number; top: number } | null>(null);
  const [message, setMessage] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);
  // Extract selection to a new note (DEC-125): a name, then the note beside this one, and a link
  // to it in place of the selection.
  const extractDialog = useRef<HTMLDialogElement>(null);
  const [extract, setExtract] = useState<{ text: string; name: string; error: string; busy: boolean }>({ text: "", name: "", error: "", busy: false });
  useEffect(() => {
    if (!floating) return;
    const hide = () => setFloating(null);
    window.addEventListener("scroll", hide, true);
    window.addEventListener("resize", hide);
    window.addEventListener("pointerdown", hide);
    return () => {
      window.removeEventListener("scroll", hide, true);
      window.removeEventListener("resize", hide);
      window.removeEventListener("pointerdown", hide);
    };
  }, [floating]);
  const run = (format: Format) => {
    setMenu(null);
    setFloating(null);
    if (format === "Link") { setUrl(""); dialog.current?.showModal(); }
    else apply(format);
  };
  const tools = () => <>
    {quick.map(({ format, label }) => <button className="format-quick" key={format} type="button" aria-label={format}
      title={format} data-format={format} onPointerDown={e => e.stopPropagation()} onMouseDown={e => e.preventDefault()} onClick={() => run(format)}>{label}</button>)}
    <button className="format-quick" type="button" aria-label="Add note link" title="Add note link" onPointerDown={e => e.stopPropagation()}
      onMouseDown={e => e.preventDefault()} onClick={() => run("Note link")}><Icon name="link" /></button>
    {/* Ask about the selection in the chat beside the page (nexus-refresh, after Manuscript's "Ask AI"). */}
    <button className="format-quick format-ask" type="button" aria-label="Ask about the selection" title="Ask about the selection (opens the chat beside the page)"
      onPointerDown={e => e.stopPropagation()} onMouseDown={e => e.preventDefault()}
      onClick={() => { const text = selection().trim(); if (text) askAbout(text); }}><Icon name="chat" /></button>
  </>;
  const clipboard = async (action: "cut" | "copy" | "paste") => {
    setMenu(null);
    focus();
    setMessage("");
    if (action !== "paste") {
      if (!document.execCommand(action)) setMessage(action === "copy" ? "Use Ctrl+C to copy." : "Use Ctrl+X to cut.");
      return;
    }
    try { const text = await navigator.clipboard.readText(); if (text) replace(text); }
    catch { setMessage("Use Ctrl+V to paste."); }
  };
  const startExtract = () => {
    setMenu(null);
    const text = selected.trim();
    if (!text) return;
    setExtract({ text, name: extractName(text), error: "", busy: false });
    extractDialog.current?.showModal();
  };
  const finishExtract = async () => {
    const name = extract.name.trim().replace(/\.md$/i, "");
    if (!name || extract.busy) return;
    const folder = path && path.includes("/") ? path.slice(0, path.lastIndexOf("/") + 1) : "";
    const target = `${folder}${name}.md`;
    setExtract(value => ({ ...value, busy: true, error: "" }));
    try {
      await api.post("/notes", { path: target, content: `${extract.text}\n` });
      const notes = await api.get<{ notes: string[] }>("/notes").then(view => view.notes, () => [target]);
      extractDialog.current?.close();
      focus();
      replace(`[[${noteTargetFor(target, notes)}]]`);
      notify(`Added “${name}”. The selection is now a link to it.`);
      setExtract(value => ({ ...value, busy: false }));
      void client.invalidateQueries({ queryKey: ["notes"] });
    } catch (error) {
      setExtract(value => ({ ...value, busy: false, error: error instanceof ApiError ? error.message : "Could not add the note." }));
    }
  };
  return <>
    <div className="selection-format" role="group" aria-label="Format selection">
      {tools()}
      <select aria-label="Formatting command" value={choice} onChange={e => setChoice(e.target.value as Format)}>
        {formats.map(kind => <option key={kind}>{kind}</option>)}
      </select>
      <button type="button" className="btn format-apply" onClick={() => run(choice)}>Apply format</button>
    </div>
    <div className="edit-surface" onPointerUp={e => {
      if (e.pointerType !== "mouse" || e.button !== 0 || !selection()) return;
      setFloating({
        left: Math.max(8, Math.min(e.clientX - 62, window.innerWidth - 136)),
        top: e.clientY > 100 ? e.clientY - 54 : e.clientY + 16,
      });
    }} onContextMenu={e => {
      e.preventDefault();
      setFloating(null);
      setSelected(selection());
      setGroup(null);
      const at = menuPoint(e);
      setMenu({ ...at, trigger: e.currentTarget.querySelector<HTMLElement>("textarea, .cm-content") ?? at.trigger });
    }} onKeyDown={e => {
      if (e.key === "ContextMenu" || (e.shiftKey && e.key === "F10")) {
        e.preventDefault();
        setSelected(selection());
        setGroup(null);
        const at = menuPoint(e);
        setMenu({ ...at, trigger: e.target instanceof HTMLElement ? e.target : at.trigger });
      } else if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === "k") {
        e.preventDefault();
        e.stopPropagation();
        run("Link");
      }
    }}>{children}</div>
    {floating && <div className="selection-float" role="group" aria-label="Selection shortcuts" style={floating}>{tools()}</div>}
    {menu && <div className="editor-actions">
      <ContextActions at={menu} label="Editor actions" dismiss={() => setMenu(null)}>
        <>
          <ContextAction icon="link" hint="[[" onClick={() => run("Note link")}>Add note link</ContextAction>
          <ContextAction icon="external" hint="Ctrl+Shift+K" onClick={() => run("Link")}>Add external link</ContextAction>
          <ContextAction icon="search" onClick={() => { setMenu(null); window.dispatchEvent(new CustomEvent("nexus:palette", { detail: selected.trim() ? quoted(selected) : "" })); }}>
            {selected.trim() ? `Search for “${quoted(selected)}”` : "Search notes"}</ContextAction>
          <hr />
          <ContextAction icon="extract" disabled={!selected.trim()} onClick={startExtract}>Extract selection to a new note</ContextAction>
          <ContextAction icon="sparkle" disabled={!selected.trim()} onClick={() => { setMenu(null); askAbout(selected.trim()); }}>Ask about the selection</ContextAction>
          <hr />
          {(["Format", "Paragraph", "Insert"] as const).map(category =>
            <ContextSubmenu key={category} icon={groupIcon[category]} label={category} open={group === category}
              onOpen={() => setGroup(category)} onClose={() => setGroup(g => (g === category ? null : g))}>
              {GROUPS[category].map(({ format, icon, hint }) => <ContextAction key={format} icon={icon} hint={hint} onClick={() => run(format)}>{format}</ContextAction>)}
            </ContextSubmenu>)}
          <hr />
          <ContextAction icon="scissors" hint="Ctrl+X" disabled={!selected} onClick={() => void clipboard("cut")}>Cut</ContextAction>
          <ContextAction icon="copy" hint="Ctrl+C" disabled={!selected} onClick={() => void clipboard("copy")}>Copy</ContextAction>
          <ContextAction icon="clipboard" hint="Ctrl+V" onClick={() => void clipboard("paste")}>Paste</ContextAction>
          <ContextAction icon="select-all" hint="Ctrl+A" onClick={() => { setMenu(null); selectAll(); }}>Select all</ContextAction>
        </>
      </ContextActions>
    </div>}
    {message && <p className="muted format-message" role="status">{message}</p>}
    <dialog ref={dialog} className="folder-dialog" aria-label="Insert link" onCancel={focus}><form onSubmit={e => {
      e.preventDefault(); dialog.current?.close(); apply("Link", url.trim());
    }}>
      <label>Destination<input required value={url} onChange={e => setUrl(e.target.value)} /></label>
      <div className="folder-actions"><button type="button" className="btn" onClick={() => { dialog.current?.close(); focus(); }}>Cancel</button>
        <button className="btn btn-primary" disabled={!url.trim()}>Insert link</button></div>
    </form></dialog>
    <dialog ref={extractDialog} className="folder-dialog extract-dialog" aria-label="Extract to a new note" onCancel={focus}><form onSubmit={e => { e.preventDefault(); void finishExtract(); }}>
      <h2>Extract to a new note</h2>
      <p className="muted">The selection moves to a new note{path && path.includes("/") ? ` in ${path.slice(0, path.lastIndexOf("/"))}` : ""}, and a link to it takes its place.</p>
      <label>Note name<input required autoFocus value={extract.name} onChange={e => setExtract(value => ({ ...value, name: e.target.value, error: "" }))} /></label>
      {extract.error ? <p className="form-error" role="alert">{extract.error}</p> : null}
      <div className="folder-actions"><button type="button" className="btn" onClick={() => { extractDialog.current?.close(); focus(); }}>Cancel</button>
        <button className="btn btn-primary" disabled={!extract.name.trim() || extract.busy}><Icon name="plus" />{extract.busy ? "Adding" : "Add note"}</button></div>
    </form></dialog>
  </>;
}
