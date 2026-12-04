// Settings' Timetable (Will, 4 December 2026, DEC-143 and DEC-144), after Temporal's Settings:
// how the week is drawn, which belongs to this computer, then the open workspace's term dates and
// block types, which belong to the workspace and travel with it.
import { useEffect, useRef, useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  CATEGORY_LABELS, HUES, KIND_HUES, KIND_LABELS, TIMETABLE_CATEGORIES, TIMETABLE_KINDS, categoryOf, kindForCategory, localDateOf, teachingWeek, weekStartsOn,
  type Hue, type TimetableCategory, type TimetableKind, type TimetableTerm, type TimetableType, type TimetableView, type WorkspaceView,
} from "@nexus/schema";
import { api, ApiError } from "../api";
import { ConfirmDelete } from "../components/ConfirmDelete";
import { ErrorNote } from "../components/ErrorNote";
import { Icon } from "../components/Icon";
import { Modal } from "../components/Modal";
import { Toggle } from "../components/Toggle";
import { notify } from "../shell/actionCards";
import { usePreferences } from "../prefs/preferences";
import { timetableKey } from "../timetable/timetableActions";
import { HourRange, IntervalSelect, LengthSelect } from "./PlanningSettings";
import { Segmented, SettingRow, SettingRows, savePreference } from "./controls";

const hueName = (h: Hue) => h[0]!.toUpperCase() + h.slice(1);
const problem = (e: unknown) => (e instanceof ApiError ? e.message : "The service did not answer.");
const shortDate = (date: string) => new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(`${date}T12:00:00Z`));

/** A colour choice: the swatch, and the hue's name in a select. */
function HueSelect({ label, value, onChange }: { label: string; value: Hue; onChange: (h: Hue) => void }) {
  return (
    <span className="set-hue">
      <span className={`mod-dot hue-${value}`} aria-hidden="true" />
      <select className="input" aria-label={label} value={value} onChange={(e) => onChange(e.target.value as Hue)}>
        {HUES.map((h) => <option key={h} value={h}>{hueName(h)}</option>)}
      </select>
    </span>
  );
}

export function TimetableSettings() {
  const prefs = usePreferences().timetable;
  const workspace = useQuery({ queryKey: ["workspace"], queryFn: () => api.get<WorkspaceView>("/workspace") });
  const ws = workspace.data?.workspace ?? null;
  return (
    <div className="set-stack">
      <section className="set-group" aria-labelledby="settings-timetable-h" id="settings-timetable">
        <h2 id="settings-timetable-h">Timetable</h2>
        <p className="set-intro">How the week is drawn, for the timetable in every workspace. Saved as you change them. The first day of the week and the clock are in Date and time.</p>
        <SettingRows label="Timetable">
          <SettingRow title="Hours shown" hint="The timetable widens to fit a class outside these hours.">
            <HourRange label="Hours shown" from={prefs.dayStart} to={prefs.dayEnd} onChange={(next) => savePreference({ timetable: next })} />
          </SettingRow>
          <SettingRow title="Time interval" hint="Where a dragged block snaps to, and where a click on the grid starts one.">
            <IntervalSelect label="Time interval" value={prefs.interval} onChange={(interval) => savePreference({ timetable: { interval } })} />
          </SettingRow>
          <SettingRow title="Default block length" hint="What a click on the grid, or Add class, gives a new block.">
            <LengthSelect label="Default block length" value={prefs.blockLength} options={[15, 30, 45, 60, 90, 120, 180]} onChange={(blockLength) => savePreference({ timetable: { blockLength } })} />
          </SettingRow>
          <SettingRow title="Show weekends" hint="Saturday and Sunday on the timetable and in Home's week.">
            <Toggle label="Show weekends" checked={prefs.weekends} onChange={(weekends) => savePreference({ timetable: { weekends } })} />
          </SettingRow>
          <SettingRow title="Colour blocks by" hint="For a block without a colour of its own: its module's colour, or its type's.">
            <Segmented label="Colour blocks by" value={prefs.colourBy} onChange={(colourBy) => savePreference({ timetable: { colourBy } })}
              options={[{ value: "module", label: "Module" }, { value: "type", label: "Type" }]} />
          </SettingRow>
        </SettingRows>
      </section>
      {ws ? <WorkspaceTimetable zone={ws.timeZone} name={ws.name} /> : (
        <section className="set-group set-sub" aria-labelledby="tt-ws-h">
          <h3 id="tt-ws-h">Term dates and block types</h3>
          <p className="set-intro">These belong to a workspace. Open one to set its terms and its own types of block.</p>
        </section>
      )}
    </div>
  );
}

function WorkspaceTimetable({ zone, name }: { zone: string; name: string }) {
  const data = useQuery({ queryKey: timetableKey, queryFn: () => api.get<TimetableView>("/timetable") });
  if (data.error) return <ErrorNote error={data.error} />;
  if (!data.data) return null;
  if (data.data.problem) return <p className="form-error" role="alert">{data.data.problem}</p>;
  return <>
    <TermDates terms={data.data.terms} zone={zone} name={name} />
    <BlockTypes view={data.data} name={name} />
  </>;
}

// ---------- Term dates ----------

function TermDates({ terms, zone, name }: { terms: TimetableTerm[]; zone: string; name: string }) {
  const [adding, setAdding] = useState(false);
  const addButton = useRef<HTMLButtonElement>(null);
  return (
    <section className="set-group set-sub" aria-labelledby="tt-terms-h">
      <div className="set-sub-head">
        <h3 id="tt-terms-h">Term dates</h3>
        <button type="button" className="btn btn-primary" ref={addButton} onClick={() => setAdding(true)}><Icon name="plus" />Add term</button>
      </div>
      <p className="set-intro">For {name}: they number the teaching weeks. A class can run in some weeks only, such as “1-6, 8-11”. Weeks in a break are not counted, so the first week back carries on the numbering.</p>
      {terms.length ? <ul className="set-terms">{terms.map((t) => <TermRow key={t.id} term={t} zone={zone} />)}</ul>
        : <p className="set-empty">No terms yet. Add one to see teaching weeks on the timetable.</p>}
      <TermDialog open={adding} onClose={() => { setAdding(false); addButton.current?.focus(); }} />
    </section>
  );
}

/** What the term means today: which week it is, or when it starts or ended. */
function termStatus(term: TimetableTerm, today: string): string {
  const first = `Week 1 starts ${shortDate(term.start)}`;
  if (today < term.start) return `${first}.`;
  if (term.end && today > term.end) return `${first}. It ended on ${shortDate(term.end)}.`;
  const now = teachingWeek(today, [term]);
  if (now?.week === null) return `${first} · the break is on now`;
  return now ? `${first} · this is Week ${now.week}, from ${shortDate(weekStartsOn(term, now.week))}` : `${first}.`;
}

function TermRow({ term, zone }: { term: TimetableTerm; zone: string }) {
  const client = useQueryClient();
  const [draft, setDraft] = useState(term);
  const [error, setError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  useEffect(() => setDraft(term), [term]);
  const refresh = () => client.invalidateQueries({ queryKey: timetableKey });
  // Saved when a field is left or a date is picked, as Temporal's: no Save button.
  const save = async (next: TimetableTerm) => {
    setDraft(next);
    const patch = Object.fromEntries((["name", "start", "end", "breakStart", "breakEnd"] as const).filter((k) => next[k] !== term[k]).map((k) => [k, k === "name" ? next[k].trim() : next[k] || null]));
    if (!Object.keys(patch).length || (patch.name !== undefined && !patch.name)) return;
    try { await api.patch(`/timetable/terms/${term.id}`, patch); setError(null); await refresh(); }
    catch (e) { setError(problem(e)); }
  };
  const remove = async () => {
    setDeleting(false);
    try {
      await api.del(`/timetable/terms/${term.id}`);
      await refresh();
      notify(`Deleted the term “${term.name}”`, {
        undo: async () => { await api.post("/timetable/terms", { name: term.name, start: term.start, end: term.end, breakStart: term.breakStart, breakEnd: term.breakEnd }); await refresh(); },
      });
    } catch (e) { notify(`Could not delete the term: ${problem(e)}`, { tone: "error" }); }
  };
  const date = (key: "start" | "end" | "breakStart" | "breakEnd", label: string, optional = false) => (
    <label>{label}{optional ? <span className="muted"> (optional)</span> : null}
      <input className="input" type="date" value={draft[key] ?? ""} required={!optional}
        onChange={(e) => { const v = e.target.value; if (key === "start" && !v) return; void save({ ...draft, [key]: v || null }); }} />
    </label>
  );
  const today = localDateOf(new Date(), zone);
  return (
    <li className="set-term" aria-label={`Term ${term.name}`}>
      <div className="set-term-fields">
        <label>Name<input className="input" value={draft.name} maxLength={60} onChange={(e) => setDraft({ ...draft, name: e.target.value })} onBlur={() => void save(draft)} /></label>
        {date("start", "Week 1 starts")}
        {date("end", "Last day", true)}
        {date("breakStart", "Break starts", true)}
        {date("breakEnd", "Break ends", true)}
      </div>
      <div className="set-term-foot">
        <p className="muted">{termStatus(term, today)}</p>
        <button type="button" className="btn btn-sm btn-delete" onClick={() => setDeleting(true)}><Icon name="trash" />Delete term</button>
      </div>
      {error ? <p className="form-error" role="alert">{error}</p> : null}
      <ConfirmDelete open={deleting} title={`Delete ${term.name}?`} action="Delete term" onConfirm={() => void remove()} onClose={() => setDeleting(false)}>
        <p>Its teaching weeks are no longer counted, so a class that runs in some weeks only stops showing in them. You can undo it straight after.</p>
      </ConfirmDelete>
    </li>
  );
}

function TermDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const client = useQueryClient();
  const blank = { name: "", start: "", end: "", breakStart: "", breakEnd: "" };
  const [form, setForm] = useState(blank);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  useEffect(() => { if (open) { setForm(blank); setError(null); } }, [open]);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const body = { name: form.name.trim(), start: form.start, end: form.end || null, breakStart: form.breakStart || null, breakEnd: form.breakEnd || null };
      await api.post("/timetable/terms", body);
      await client.invalidateQueries({ queryKey: timetableKey });
      notify(`Added the term “${body.name}”`);
      onClose();
    } catch (err) { setError(problem(err)); } finally { setSaving(false); }
  };
  const field = (key: keyof typeof blank, label: string, optional = false) => (
    <label>{label}{optional ? <span className="muted"> (optional)</span> : null}
      <input className="input" type="date" value={form[key]} required={!optional} onChange={(e) => setForm({ ...form, [key]: e.target.value })} />
    </label>
  );
  return (
    <Modal open={open} onClose={onClose} title="Add term" footer={<>
      <button type="button" className="btn" onClick={onClose}>Cancel</button>
      <button type="submit" form="add-term-form" className="btn btn-primary" disabled={saving || !form.name.trim() || !form.start}><Icon name="plus" />Add term</button>
    </>}>
      <form id="add-term-form" className="form-stack" onSubmit={(e) => void submit(e)} aria-label="Add term">
        <label>Name<input className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Semester 1" maxLength={60} required autoFocus /></label>
        <div className="form-grid">{field("start", "Week 1 starts")}{field("end", "Last day", true)}</div>
        <div className="form-grid">{field("breakStart", "Break starts", true)}{field("breakEnd", "Break ends", true)}</div>
        <p className="muted">A break, such as the winter vacation, is not counted: the first week back carries on from the last week before it.</p>
        {error ? <p className="form-error" role="alert">{error}</p> : null}
      </form>
    </Modal>
  );
}

// ---------- Block types ----------

function BlockTypes({ view, name }: { view: TimetableView; name: string }) {
  const [adding, setAdding] = useState(false);
  const addButton = useRef<HTMLButtonElement>(null);
  const uses = (pred: (e: TimetableView["entries"][number]) => boolean) => view.entries.filter(pred).length;
  return (
    <section className="set-group set-sub" aria-labelledby="tt-types-h">
      <div className="set-sub-head">
        <h3 id="tt-types-h">Block types</h3>
        <button type="button" className="btn btn-primary" ref={addButton} onClick={() => setAdding(true)}><Icon name="plus" />Add type</button>
      </div>
      <p className="set-intro">For {name}: rename or recolour the built-in types, or add your own, such as Exam or Revision. A type's category decides which filter on the timetable shows it.</p>
      <ul className="set-types" aria-label="Block types">
        {TIMETABLE_KINDS.map((k) => <KindRow key={k} kind={k} style={view.kinds[k]} count={uses((e) => e.kind === k && !e.typeId)} />)}
        {view.types.map((t) => <TypeRow key={t.id} type={t} count={uses((e) => e.typeId === t.id)} />)}
      </ul>
      <TypeDialog open={adding} onClose={() => { setAdding(false); addButton.current?.focus(); }} />
    </section>
  );
}

const usage = (n: number) => (n ? `${n} ${n === 1 ? "block" : "blocks"}` : "");

/** Saves a name when the field is left, and a colour at once. */
function useTypeSave(url: string) {
  const client = useQueryClient();
  return async (patch: Record<string, unknown>) => {
    try { await api.patch(url, patch); await client.invalidateQueries({ queryKey: timetableKey }); return true; }
    catch (e) { notify(`Could not save the type: ${problem(e)}`, { tone: "error" }); await client.invalidateQueries({ queryKey: timetableKey }); return false; }
  };
}

function KindRow({ kind, style, count }: { kind: TimetableKind; style?: { label?: string; hue?: Hue }; count: number }) {
  const save = useTypeSave(`/timetable/kinds/${kind}`);
  const label = style?.label ?? KIND_LABELS[kind];
  const [draft, setDraft] = useState(label);
  useEffect(() => setDraft(label), [label]);
  const changed = style?.label !== undefined || style?.hue !== undefined;
  const commit = () => {
    const next = draft.trim();
    if (!next) { setDraft(label); return; }
    if (next !== label) void save({ label: next === KIND_LABELS[kind] ? null : next });
  };
  return (
    <li className="set-type">
      <HueSelect label={`${label} colour`} value={style?.hue ?? KIND_HUES[kind]} onChange={(hue) => void save({ hue: hue === KIND_HUES[kind] ? null : hue })} />
      <input className="input" aria-label={`${KIND_LABELS[kind]} name`} value={draft} maxLength={40} onChange={(e) => setDraft(e.target.value)} onBlur={commit} onKeyDown={(e) => { if (e.key === "Enter") commit(); }} />
      <span className="set-type-cat">{CATEGORY_LABELS[categoryOf(kind)]}</span>
      <span className="set-type-count">{usage(count)}</span>
      {changed ? <button type="button" className="icon-btn" aria-label={`Put back the built-in name and colour of ${KIND_LABELS[kind]}`} onClick={() => void save({ label: null, hue: null })}><Icon name="undo" /></button> : <span className="set-type-tool" />}
    </li>
  );
}

function TypeRow({ type, count }: { type: TimetableType; count: number }) {
  const client = useQueryClient();
  const save = useTypeSave(`/timetable/types/${type.id}`);
  const [draft, setDraft] = useState(type.label);
  const [deleting, setDeleting] = useState(false);
  useEffect(() => setDraft(type.label), [type.label]);
  const commit = () => {
    const next = draft.trim();
    if (!next) { setDraft(type.label); return; }
    if (next !== type.label) void save({ label: next });
  };
  const remove = async () => {
    setDeleting(false);
    try {
      await api.del(`/timetable/types/${type.id}`);
      await client.invalidateQueries({ queryKey: timetableKey });
      notify(`Deleted the type “${type.label}”`);
    } catch (e) { notify(`Could not delete the type: ${problem(e)}`, { tone: "error" }); }
  };
  return (
    <li className="set-type">
      <HueSelect label={`${type.label} colour`} value={type.hue} onChange={(hue) => void save({ hue })} />
      <input className="input" aria-label={`${type.label} name`} value={draft} maxLength={40} onChange={(e) => setDraft(e.target.value)} onBlur={commit} onKeyDown={(e) => { if (e.key === "Enter") commit(); }} />
      <select className="input set-type-cat" aria-label={`${type.label} category`} value={type.category} onChange={(e) => void save({ category: e.target.value as TimetableCategory })}>
        {TIMETABLE_CATEGORIES.map((c) => <option key={c} value={c}>{CATEGORY_LABELS[c]}</option>)}
      </select>
      <span className="set-type-count">{usage(count)}</span>
      <button type="button" className="icon-btn is-delete" aria-label={`Delete ${type.label}`} onClick={() => setDeleting(true)}><Icon name="trash" /></button>
      <ConfirmDelete open={deleting} title={`Delete ${type.label}?`} action="Delete type" onConfirm={() => void remove()} onClose={() => setDeleting(false)}>
        <p>{count ? `Its ${usage(count)} stay on the timetable, as ${KIND_LABELS[kindForCategory(type.category)]}.` : "No block uses it."} This cannot be undone.</p>
      </ConfirmDelete>
    </li>
  );
}

function TypeDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const client = useQueryClient();
  const [label, setLabel] = useState("");
  const [category, setCategory] = useState<TimetableCategory>("classes");
  const [hue, setHue] = useState<Hue>("teal");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  useEffect(() => { if (open) { setLabel(""); setCategory("classes"); setHue("teal"); setError(null); } }, [open]);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const type = await api.post<TimetableType>("/timetable/types", { label: label.trim(), category, hue });
      await client.invalidateQueries({ queryKey: timetableKey });
      notify(`Added the type “${type.label}”`, {
        undo: async () => { await api.del(`/timetable/types/${type.id}`); await client.invalidateQueries({ queryKey: timetableKey }); },
      });
      onClose();
    } catch (err) { setError(problem(err)); } finally { setSaving(false); }
  };
  return (
    <Modal open={open} onClose={onClose} title="Add type" footer={<>
      <button type="button" className="btn" onClick={onClose}>Cancel</button>
      <button type="submit" form="add-type-form" className="btn btn-primary" disabled={saving || !label.trim()}><Icon name="plus" />Add type</button>
    </>}>
      <form id="add-type-form" className="form-stack" onSubmit={(e) => void submit(e)} aria-label="Add type">
        <label>Name<input className="input" value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Exam, Revision, Practical" maxLength={40} required autoFocus /></label>
        <div className="form-grid">
          <label>Category
            <select className="input" value={category} onChange={(e) => setCategory(e.target.value as TimetableCategory)}>
              {TIMETABLE_CATEGORIES.map((c) => <option key={c} value={c}>{CATEGORY_LABELS[c]}</option>)}
            </select>
          </label>
          <div className="field"><span className="field-label">Colour</span><HueSelect label="Colour" value={hue} onChange={setHue} /></div>
        </div>
        {error ? <p className="form-error" role="alert">{error}</p> : null}
      </form>
    </Modal>
  );
}
