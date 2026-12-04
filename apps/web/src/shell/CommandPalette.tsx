// Search notes, issues and pages from anywhere (wireframe features, Requirement 3). A modal
// dialog with a combobox and a grouped listbox (WAI-ARIA combobox pattern): focus stays in the
// field, the arrow keys move the active option, Enter opens it, Escape closes the dialog and
// returns focus to where it was. Opened by the shell's Search button, Ctrl+K and Cmd+K.
import { toggleTheme } from "../theme/appearance";
import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useNavigate } from "react-router";
import type { SearchAllView } from "@nexus/schema";
import { api } from "../api";
import { belongsToText, moveActive, paletteGroups, type PaletteOption } from "./palette";
import { pages } from "./pages";
import { Icon, type IconName } from "../components/Icon";

export const PALETTE_NAME = "Search notes, issues and pages";
const DEBOUNCE_MS = 150;
const INPUT_ID = "palette-input";

const onMac = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform);
/** A page shows its section icon; an issue the board and a note section the note. */
const optionIcon = (o: PaletteOption): IconName =>
  o.kind === "page" ? pages.find((p) => p.to === o.to)?.icon ?? "chevron-right" : o.kind === "issue" ? "board" : "note";

/**
 * The top bar's search trigger. Its name stays "Search"; the rest of the visible text ("notes
 * and issues", or "pages" with no workspace open) reads as a placeholder and is hidden from
 * assistive technology. Ctrl+K and Cmd+K do the same from anywhere (see App.tsx).
 */
export function SearchButton({ onOpen, hasWorkspace = true }: { onOpen: () => void; hasWorkspace?: boolean }) {
  return (
    <button type="button" className="search" aria-keyshortcuts="Control+K" onClick={onOpen}>
      <Icon name="search" />
      <span className="search-text">Search<span aria-hidden="true">{hasWorkspace ? " notes and issues" : " pages"}</span></span>
      <span className="keys" aria-hidden="true"><kbd>{onMac ? "Cmd" : "Ctrl"}</kbd><kbd>K</kbd></span>
    </button>
  );
}

export function CommandPalette({ open, initial = "", hasWorkspace, onClose }: { open: boolean; initial?: string; hasWorkspace: boolean; onClose: () => void }) {
  const navigate = useNavigate();
  const dialog = useRef<HTMLDialogElement>(null);
  // Where focus was before the dialog opened; cleared when a result navigates elsewhere.
  const returnTo = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const d = dialog.current;
    if (!d) return;
    if (open && !d.open) {
      returnTo.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      d.showModal();
      document.getElementById(INPUT_ID)?.focus();
    } else if (!open && d.open) {
      d.close();
    }
  }, [open]);

  // Escape (the dialog's cancel), a result and a press on the backdrop all end here.
  const onDialogClose = () => {
    const back = returnTo.current;
    returnTo.current = null;
    if (back?.isConnected) back.focus();
    onClose();
  };

  const go = (to: string) => {
    if (to === "action:theme") { dialog.current?.close(); toggleTheme(); return; }
    if (to === "action:shortcuts") { dialog.current?.close(); window.dispatchEvent(new Event("nexus:shortcuts")); return; }
    returnTo.current = null;
    dialog.current?.close();
    // Focus starts at the page's content; a page that focuses something itself (the linked
    // heading of a note, a form's first field) moves it on from there.
    document.getElementById("main")?.focus({ preventScroll: true });
    navigate(to);
  };

  return (
    <dialog
      ref={dialog} className="command-palette" aria-label={PALETTE_NAME} onClose={onDialogClose}
      onClick={(e) => { if (e.target === dialog.current) dialog.current?.close(); }}
    >
      {open ? <PaletteBody initial={initial} hasWorkspace={hasWorkspace} onOpen={go} /> : null}
    </dialog>
  );
}

function PaletteBody({ initial, hasWorkspace, onOpen }: { initial: string; hasWorkspace: boolean; onOpen: (to: string) => void }) {
  const [text, setText] = useState(initial);
  const [query, setQuery] = useState(initial.trim());
  const [active, setActive] = useState(0);
  useEffect(() => {
    const t = setTimeout(() => setQuery(text.trim()), DEBOUNCE_MS);
    return () => clearTimeout(t);
  }, [text]);

  const results = useQuery({
    queryKey: ["search-all", query],
    enabled: hasWorkspace && query.length > 0,
    queryFn: () => api.get<SearchAllView>(`/search/all?q=${encodeURIComponent(query)}&limit=8`),
    placeholderData: keepPreviousData,
  });
  // Pages follow the typing at once; issues and notes follow the debounced query.
  const groups = useMemo(() => paletteGroups(text, query && hasWorkspace ? results.data : undefined, hasWorkspace), [text, query, results.data, hasWorkspace]);
  const options: PaletteOption[] = useMemo(() => groups.flatMap((g) => g.options), [groups]);
  const current = options.length ? options[Math.min(Math.max(active, 0), options.length - 1)] : undefined;
  useEffect(() => { setActive(0); }, [text, query]);
  useEffect(() => {
    if (current) document.getElementById(current.id)?.scrollIntoView({ block: "nearest" });
  }, [current?.id]);

  const typed = text.trim();
  const searching = hasWorkspace && typed.length > 0 && (typed !== query || results.isFetching);
  // The query the issue and note results on screen answer; null while they are an earlier
  // query's, kept on screen until the new ones arrive. Only results for the text in the field
  // can be opened, so a quick Enter never opens what the previous text found (R7-12).
  const resultsFor = hasWorkspace && query && results.data && !results.isPlaceholderData ? query : null;
  const opens = (o: PaletteOption) => belongsToText(o, text, resultsFor);
  // The text for which Enter was pressed too early, so the status can say why nothing opened.
  const [early, setEarly] = useState<string | null>(null);
  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      setActive((i) => moveActive(Math.min(i, options.length - 1), options.length, e.key === "ArrowDown" ? 1 : -1));
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (current && opens(current)) onOpen(current.to);
      else if (current) setEarly(typed);
    }
  };

  let status: string;
  if (!typed) status = hasWorkspace ? `${options.length} pages. Type to search notes and issues.` : `${options.length} pages.`;
  else if (searching) status = early === typed ? `Still searching for “${typed}”. Press Enter again when the results show.` : "Searching…";
  else if (!options.length) status = `Nothing matches “${typed}”.`;
  else status = `${options.length} ${options.length === 1 ? "result" : "results"}.`;

  return (
    <div className="command-body">
      <div className="command-field">
        <Icon name="search" />
        <label htmlFor={INPUT_ID} className="visually-hidden">{PALETTE_NAME}</label>
        <input
          id={INPUT_ID} type="text" role="combobox" autoComplete="off" spellCheck={false}
          aria-expanded={options.length > 0} aria-controls="palette-list" aria-autocomplete="list"
          aria-activedescendant={current?.id} aria-describedby="palette-help"
          placeholder={hasWorkspace ? "Search notes, issues and pages" : "Go to a page"}
          value={text} onChange={(e) => { setText(e.target.value); setEarly(null); }} onKeyDown={onKey}
        />
        <kbd aria-hidden="true">Esc</kbd>
      </div>
      <div role="listbox" id="palette-list" aria-label="Results" className="command-list">
        {groups.map((g) => (
          <div role="group" key={g.id} aria-labelledby={`command-group-${g.id}`} className="command-group">
            <div role="presentation" id={`command-group-${g.id}`} className="command-group-label">{g.label}</div>
            {g.options.map((o) => (
              <div
                role="option" key={o.id} id={o.id} aria-selected={o.id === current?.id} className="command-option" data-kind={o.kind}
                // An earlier query's result, shown until the new ones arrive: it cannot be opened,
                // because the element may change to another result under the pointer (R7-12).
                aria-disabled={opens(o) ? undefined : true}
                onMouseDown={(e) => e.preventDefault()}
                onMouseMove={() => { const i = options.indexOf(o); if (i !== active) setActive(i); }}
                onClick={() => { if (opens(o)) onOpen(o.to); }}
              >
                <Icon name={optionIcon(o)} />
                <span className="command-option-label">{o.label}</span>
                <span className="command-option-hint">{o.hint}</span>
              </div>
            ))}
          </div>
        ))}
      </div>
      {typed && !searching && !options.length ? <p className="command-empty">No pages, issues or notes match “{typed}”.</p> : null}
      {results.error ? <p className="command-empty" role="alert">Search is not available right now. {(results.error as Error).message}</p> : null}
      {!hasWorkspace ? <p className="command-empty">Open a workspace to search its notes and issues.</p> : null}
      <p className="command-help">
        <span id="palette-help">Arrow keys move, Enter opens, Esc closes.</span>
        <span className="visually-hidden" role="status" aria-live="polite">{status}</span>
      </p>
    </div>
  );
}
