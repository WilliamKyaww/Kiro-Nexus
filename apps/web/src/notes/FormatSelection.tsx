import { useEffect, useRef, useState, type ReactNode } from "react";
import { ContextAction, ContextActions, menuPoint, type MenuPoint } from "./ContextActions";
import { Icon } from "../components/Icon";
import { blockFormats, formats, inlineFormats, type Format } from "./formatting";

const quick = [{ format: "Bold", label: "B" }, { format: "Italic", label: "I" }, { format: "Inline code", label: "{}" }] as const;

export function FormatSelection({ apply, focus, selection, replace, selectAll, children }: {
  apply: (format: Format, url?: string) => void;
  focus: () => void;
  selection: () => string;
  replace: (text: string) => void;
  selectAll: () => void;
  children: ReactNode;
}) {
  const [choice, setChoice] = useState<Format>("Bold");
  const [url, setUrl] = useState("");
  const [menu, setMenu] = useState<MenuPoint | null>(null);
  const [group, setGroup] = useState<"Format" | "Paragraph" | "Insert" | null>(null);
  const [selected, setSelected] = useState(false);
  const [floating, setFloating] = useState<{ left: number; top: number } | null>(null);
  const [message, setMessage] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);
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
      onClick={() => { const text = selection().trim(); if (text) window.dispatchEvent(new CustomEvent("nexus:chat-draft", { detail: `About this passage:\n\n> ${text.slice(0, 1200).replace(/\n/g, "\n> ")}\n\n` })); }}><Icon name="chat" /></button>
  </>;
  const showGroup = (next: typeof group) => {
    setGroup(next);
    requestAnimationFrame(() => document.querySelector<HTMLElement>(".editor-actions [role=menuitem]")?.focus({ preventScroll: true }));
  };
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
      setSelected(!!selection());
      setGroup(null);
      const at = menuPoint(e);
      setMenu({ ...at, trigger: e.currentTarget.querySelector<HTMLElement>("textarea, .cm-content") ?? at.trigger });
    }} onKeyDown={e => {
      if (e.key === "ContextMenu" || (e.shiftKey && e.key === "F10")) {
        e.preventDefault();
        setSelected(!!selection());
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
      <ContextActions at={menu} label={group ?? "Editor actions"} dismiss={() => setMenu(null)}>
        {group ? <>
          <ContextAction icon="chevron-left" onClick={() => showGroup(null)}>Editor actions</ContextAction>
          <hr />
          {(group === "Format" ? inlineFormats : group === "Paragraph" ? blockFormats : ["Table", "Horizontal rule", "Code block"] as const)
            .map(format => <ContextAction key={format} onClick={() => run(format)}>{format}</ContextAction>)}
        </> : <>
          <ContextAction icon="link" onClick={() => run("Note link")}>Add note link</ContextAction>
          <ContextAction icon="link" hint="Ctrl+Shift+K" onClick={() => run("Link")}>Add external link</ContextAction>
          <hr />
          {(["Format", "Paragraph", "Insert"] as const).map(category =>
            <ContextAction key={category} icon="chevron-right" onClick={() => showGroup(category)}>{category}</ContextAction>)}
          <hr />
          <ContextAction hint="Ctrl+X" disabled={!selected} onClick={() => void clipboard("cut")}>Cut</ContextAction>
          <ContextAction icon="copy" hint="Ctrl+C" disabled={!selected} onClick={() => void clipboard("copy")}>Copy</ContextAction>
          <ContextAction hint="Ctrl+V" onClick={() => void clipboard("paste")}>Paste as plain text</ContextAction>
          <ContextAction hint="Ctrl+A" onClick={() => { setMenu(null); selectAll(); }}>Select all</ContextAction>
        </>}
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
  </>;
}
