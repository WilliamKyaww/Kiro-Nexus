// The graph's settings (after Obsidian's graph view): a gear in the canvas corner opens a panel
// with four sections that fold away. Filters narrow what is drawn; Groups colour nodes by a
// search; Display sets arrows, the text fade threshold, node size and link thickness, and
// replays the drawing; Forces tune the layout. Restore puts every setting back.
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Icon } from "../components/Icon";
import { Toggle } from "../components/Toggle";
import { DEFAULT_SETTINGS, HUES, MAX_GROUPS, nextHue, RANGES, type GraphSettings, type Hue } from "./settings";

type Section = "filters" | "groups" | "display" | "forces";
const SECTIONS_KEY = "nexus.graph.sections";
const loadSections = (): Record<Section, boolean> => {
  const fallback = { filters: true, groups: false, display: false, forces: false };
  try { return { ...fallback, ...(JSON.parse(localStorage.getItem(SECTIONS_KEY) ?? "null") as Partial<Record<Section, boolean>> | null) }; } catch { return fallback; }
};

export const SEARCH_HINT = "Words search titles and text. path:, file:, tag:, kind:, status:, content:, line:, block:, section:, task:, [property:value] and /regex/ narrow it; -word leaves out; OR and (brackets) give alternatives.";

function Fold({ id, title, open, onToggle, children }: { id: Section; title: string; open: boolean; onToggle: (id: Section, open: boolean) => void; children: ReactNode }) {
  return (
    <details className="gs-section" open={open} onToggle={(e) => { if (e.currentTarget.open !== open) onToggle(id, e.currentTarget.open); }}>
      <summary><Icon name="expand" /><span>{title}</span></summary>
      <div className="gs-body">{children}</div>
    </details>
  );
}

function Switch({ label, checked, onChange, hint }: { label: string; checked: boolean; onChange: (v: boolean) => void; hint?: string }) {
  return <div className="gs-row" title={hint}><span>{label}</span><Toggle size="sm" label={label} checked={checked} onChange={onChange} title={hint ?? label} /></div>;
}

type NumberKey = keyof typeof RANGES;
function Slider({ label, name, settings, onChange, format }: { label: string; name: NumberKey; settings: GraphSettings; onChange: (patch: Partial<GraphSettings>) => void; format?: (v: number) => string }) {
  const { min, max, step } = RANGES[name];
  const value = settings[name];
  const shown = format ? format(value) : String(Math.round(value * 100) / 100);
  const id = useId();
  // The label names the range input by id: an <output> inside a wrapping <label> would take
  // the label for itself (it is labelable too) and leave the slider unnamed.
  return (
    <div className="gs-slider">
      <div className="gs-slider-head"><label htmlFor={id}>{label}</label><output htmlFor={id}>{shown}</output></div>
      <input id={id} type="range" min={min} max={max} step={step} value={value} aria-valuetext={shown}
        onChange={(e) => onChange({ [name]: Number(e.target.value) } as Partial<GraphSettings>)} />
    </div>
  );
}

function HueChoice({ value, onChange, label }: { value: Hue; onChange: (hue: Hue) => void; label: string }) {
  return (
    <div className="gs-hues" role="radiogroup" aria-label={label}>
      {HUES.map((hue) => (
        <button key={hue} type="button" role="radio" aria-checked={hue === value} aria-label={hue[0]!.toUpperCase() + hue.slice(1)} title={hue[0]!.toUpperCase() + hue.slice(1)}
          className={`gs-hue hue-${hue}`} onClick={() => onChange(hue)} />
      ))}
    </div>
  );
}

export function GraphSettingsButton({ open, onToggle }: { open: boolean; onToggle: () => void }) {
  return (
    <button type="button" className={open ? "btn graph-settings-button is-open" : "btn graph-settings-button"} aria-expanded={open} aria-controls="graph-settings"
      aria-label="Graph settings" title="Graph settings" onClick={onToggle}><Icon name="settings" /></button>
  );
}

export function GraphSettingsPanel({ settings, onChange, onClose, onAnimate, canAnimate, extrasShown, readingText = false, textError = false }: {
  settings: GraphSettings;
  onChange: (patch: Partial<GraphSettings>) => void;
  onClose: () => void;
  onAnimate: () => void;
  canAnimate: boolean;
  /** While the notes' text is being fetched for a search that reads it. */
  readingText?: boolean;
  /** The notes' text could not be fetched, so words match names only. */
  textError?: boolean;
  /** How many tags, attachments and unwritten notes the filters add, for the hints. */
  extrasShown?: { tags: number; files: number; missing: number };
}) {
  const [sections, setSections] = useState(loadSections);
  const toggle = (id: Section, open: boolean) => setSections((s) => {
    const next = { ...s, [id]: open };
    try { localStorage.setItem(SECTIONS_KEY, JSON.stringify(next)); } catch { /* storage blocked */ }
    return next;
  });
  const panel = useRef<HTMLElement>(null);
  useEffect(() => {
    const el = panel.current;
    if (!el) return;
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopPropagation(); onClose(); } };
    el.addEventListener("keydown", key);
    return () => el.removeEventListener("keydown", key);
  }, [onClose]);
  const groups = settings.groups;
  const setGroup = (i: number, patch: Partial<GraphSettings["groups"][number]>) => onChange({ groups: groups.map((g, k) => (k === i ? { ...g, ...patch } : g)) });
  const none = (n: number | undefined, what: string) => (n === 0 ? `No ${what} in this workspace yet.` : undefined);

  return (
    <aside ref={panel} id="graph-settings" className="graph-settings" aria-label="Graph settings">
      <div className="gs-head">
        <span>Graph settings</span>
        <button type="button" className="btn gs-icon" aria-label="Restore default settings" title="Restore default settings" onClick={() => onChange({ ...DEFAULT_SETTINGS, groups: [] })}><Icon name="refresh" /></button>
        <button type="button" className="btn gs-icon" aria-label="Close graph settings" title="Close" onClick={onClose}><Icon name="x" /></button>
      </div>

      <Fold id="filters" title="Filters" open={sections.filters} onToggle={toggle}>
        <label className="gs-search">
          <span className="visually-hidden">Search files</span>
          <Icon name="search" />
          <input type="search" placeholder="Search files…" value={settings.search} onChange={(e) => onChange({ search: e.target.value })}
            aria-describedby="graph-search-hint" spellCheck={false} />
        </label>
        <p className="gs-hint" id="graph-search-hint">{SEARCH_HINT}</p>
        <p className="gs-hint gs-status" role="status">{textError ? "The notes’ text could not be read, so words match names only." : readingText ? "Reading the notes’ text…" : ""}</p>
        <Switch label="Tags" checked={settings.tags} onChange={(tags) => onChange({ tags })} hint={none(extrasShown?.tags, "note or issue has tags") ?? "Show each tag of the notes and issues as a node: #tags in the text and properties, and issue labels"} />
        <Switch label="Attachments" checked={settings.attachments} onChange={(attachments) => onChange({ attachments })} hint={none(extrasShown?.files, "note links to an attachment") ?? "Show files that notes link to"} />
        <Switch label="Existing files only" checked={settings.existingOnly} onChange={(existingOnly) => onChange({ existingOnly })} hint={none(extrasShown?.missing, "link points at a missing note") ?? "Turn off to show links to notes not yet written"} />
        <Switch label="Unlinked notes" checked={settings.unlinked} onChange={(unlinked) => onChange({ unlinked })} hint="Notes with no links (Obsidian's orphans)" />
        <Switch label="Issues" checked={settings.issues} onChange={(issues) => onChange({ issues })} />
      </Fold>

      <Fold id="groups" title="Groups" open={sections.groups} onToggle={toggle}>
        {groups.length ? (
          <ol className="gs-groups">
            {groups.map((g, i) => (
              <li key={i} className={`gs-group hue-${g.hue}`}>
                <div className="gs-group-head">
                  <span className="gs-group-dot" aria-hidden="true" />
                  <input type="text" aria-label={`Group ${i + 1} search`} placeholder="Enter query…" value={g.query} spellCheck={false}
                    onChange={(e) => setGroup(i, { query: e.target.value })} />
                  <button type="button" className="btn gs-icon" aria-label={`Remove group ${i + 1}`} title="Remove group"
                    onClick={() => onChange({ groups: groups.filter((_, k) => k !== i) })}><Icon name="x" /></button>
                </div>
                <HueChoice label={`Group ${i + 1} colour`} value={g.hue} onChange={(hue) => setGroup(i, { hue })} />
              </li>
            ))}
          </ol>
        ) : <p className="gs-hint">Colour the nodes a search finds, such as path:meetings, tag:project or [status:draft]. The first matching group wins.</p>}
        <Switch label="Colour by folder" checked={settings.folderColours} onChange={(folderColours) => onChange({ folderColours })} hint="Notes in no group take a colour from their top-level folder" />
        <button type="button" className="btn btn-primary gs-wide" disabled={groups.length >= MAX_GROUPS}
          onClick={() => onChange({ groups: [...groups, { query: "", hue: nextHue(groups) }] })}><Icon name="plus" />Add group</button>
      </Fold>

      <Fold id="display" title="Display" open={sections.display} onToggle={toggle}>
        <Switch label="Arrows" checked={settings.arrows} onChange={(arrows) => onChange({ arrows })} hint="Show which way each link points" />
        <Slider label="Text fade threshold" name="textFade" settings={settings} onChange={onChange} format={(v) => (v > 0 ? `+${v.toFixed(1)}` : v.toFixed(1))} />
        <Slider label="Node size" name="nodeSize" settings={settings} onChange={onChange} format={(v) => `${Math.round(v * 100)}%`} />
        <Slider label="Link thickness" name="linkThickness" settings={settings} onChange={onChange} format={(v) => `${Math.round(v * 100)}%`} />
        <button type="button" className="btn btn-primary gs-wide" onClick={onAnimate} disabled={!canAnimate}
          title={canAnimate ? "Build the drawing again in the order the notes and issues were made" : "Animation is off: the system asks for reduced motion, or the graph is too large"}>Animate</button>
      </Fold>

      <Fold id="forces" title="Forces" open={sections.forces} onToggle={toggle}>
        <Slider label="Centre force" name="centre" settings={settings} onChange={onChange} />
        <Slider label="Repel force" name="repel" settings={settings} onChange={onChange} />
        <Slider label="Link force" name="linkForce" settings={settings} onChange={onChange} />
        <Slider label="Link distance" name="linkDistance" settings={settings} onChange={onChange} />
      </Fold>
    </aside>
  );
}
