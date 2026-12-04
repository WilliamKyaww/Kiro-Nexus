// Adding and editing a timetable entry, and managing modules (nexus-refresh, DEC-049).
import { useEffect, useState, type FormEvent } from "react";
import { HUES, TIMETABLE_KINDS, isClass, type Hue, type TimetableEntry, type TimetableKind, type TimetableModule } from "@nexus/schema";
import { api, ApiError } from "../api";
import { Icon } from "../components/Icon";
import { ConfirmDelete } from "../components/ConfirmDelete";
import { Modal } from "../components/Modal";
import { WEEKDAYS } from "./layout";
import { useQueryClient } from "@tanstack/react-query";
import { entryFields, timetableCards } from "./timetableActions";

export const kindLabel: Record<TimetableKind, string> = {
  lecture: "Lecture", lab: "Lab", seminar: "Seminar", tutorial: "Tutorial", workshop: "Workshop", drop_in: "Drop-in",
  extracurricular: "Extracurricular", social: "Social", wellbeing: "Wellbeing", life_admin: "Life admin", work: "Work", other: "Other",
};

function HuePicker({ value, onChange, allowNone }: { value: Hue | null; onChange: (h: Hue | null) => void; allowNone?: boolean }) {
  return (
    <div className="hue-picker" role="radiogroup" aria-label="Colour">
      {allowNone ? <button type="button" role="radio" aria-checked={value === null} className="hue-swatch hue-none" onClick={() => onChange(null)} title="Module colour">Auto</button> : null}
      {HUES.map((h) => <button key={h} type="button" role="radio" aria-checked={value === h} aria-label={h} title={h} className={`hue-swatch hue-${h}`} onClick={() => onChange(h)} />)}
    </div>
  );
}

const blank = (weekday: number, start: string, owner: string) => {
  const [h, m] = start.split(":").map(Number);
  const endMin = Math.min(23 * 60 + 59, h! * 60 + m! + 60);
  return {
    title: "", kind: "lecture" as TimetableKind, moduleId: "" as string, owner, weekday, start, end: `${String(Math.floor(endMin / 60)).padStart(2, "0")}:${String(endMin % 60).padStart(2, "0")}`,
    location: "", notes: "", from: "", until: "", hue: null as Hue | null,
  };
};

/** Adds an entry (from a copy's fields when duplicating, DEC-124) or edits one. */
export function EntryDialog({ open, entry, copy, weekday, start, owner, modules, owners, onClose, onSaved }: {
  open: boolean; entry: TimetableEntry | null; copy?: TimetableEntry | null; weekday: number; start: string; owner: string; modules: TimetableModule[]; owners: string[];
  onClose: () => void; onSaved: (message: string) => void;
}) {
  const client = useQueryClient();
  const [form, setForm] = useState(blank(weekday, start, owner));
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    if (!open) return;
    setError(null);
    const from = entry ?? copy;
    setForm(from ? {
      title: from.title, kind: from.kind, moduleId: from.moduleId ?? "", owner: from.owner, weekday: from.weekday, start: from.start, end: from.end,
      location: from.location ?? "", notes: from.notes ?? "", from: from.from ?? "", until: from.until ?? "", hue: from.hue,
    } : blank(weekday, start, owner));
  }, [open, entry, copy, weekday, start, owner]);
  const set = <K extends keyof typeof form>(k: K, v: (typeof form)[K]) => setForm((f) => ({ ...f, [k]: v }));
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    const body = {
      title: form.title.trim(), kind: form.kind, moduleId: form.moduleId || null, owner: form.owner, weekday: Number(form.weekday), start: form.start, end: form.end,
      location: form.location.trim() || null, notes: form.notes.trim() || null, from: form.from || null, until: form.until || null, hue: form.hue,
    };
    try {
      // A corner card says so, with Undo (DEC-131).
      const cards = timetableCards(client);
      if (entry) {
        await api.patch(`/timetable/entries/${entry.id}`, { baseRevision: entry.revision, patch: body });
        cards.changed(entry.id, `Updated “${body.title}”`, entryFields(entry), body);
      } else cards.added(await api.post<TimetableEntry>("/timetable/entries", body));
      onSaved(entry ? `Saved ${body.title}.` : `Added ${body.title}.`);
      onClose();
    } catch (err) { setError(err instanceof ApiError ? err.message : "Could not save it."); } finally { setSaving(false); }
  };
  const personal = !isClass(form.kind);
  return (
    <Modal open={open} onClose={onClose} title={entry ? "Edit entry" : "Add to your timetable"} wide footer={
      <>
        <button type="button" className="btn" onClick={onClose}>Cancel</button>
        <button type="submit" form="tt-entry-form" className="btn btn-primary" disabled={saving || !form.title.trim()}>{saving ? "Saving" : entry ? "Save" : "Add to timetable"}</button>
      </>
    }>
      <form id="tt-entry-form" className="form-stack" onSubmit={(e) => void submit(e)} aria-label={entry ? "Edit entry" : "Add to your timetable"}>
        <label>Title<input className="input" value={form.title} onChange={(e) => set("title", e.target.value)} placeholder={personal ? "Gym, Society meet-up, Shopping…" : "Distributed Systems lecture"} required autoFocus /></label>
        <div className="form-grid">
          <label>Type
            <select className="input" value={form.kind} onChange={(e) => set("kind", e.target.value as TimetableKind)}>
              <optgroup label="Classes">{TIMETABLE_KINDS.filter((k) => isClass(k)).map((k) => <option key={k} value={k}>{kindLabel[k]}</option>)}</optgroup>
              <optgroup label="Personal">{TIMETABLE_KINDS.filter((k) => !isClass(k)).map((k) => <option key={k} value={k}>{kindLabel[k]}</option>)}</optgroup>
            </select>
          </label>
          <label>Module
            <select className="input" value={form.moduleId} onChange={(e) => set("moduleId", e.target.value)}>
              <option value="">None</option>
              {modules.map((m) => <option key={m.id} value={m.id}>{m.code} · {m.name}</option>)}
            </select>
          </label>
          <label>Whose
            <select className="input" value={form.owner} onChange={(e) => set("owner", e.target.value)}>
              {owners.map((o) => <option key={o} value={o}>{o === "me" ? "Me" : o}</option>)}
            </select>
          </label>
        </div>
        <div className="form-grid">
          <label>Day
            <select className="input" value={form.weekday} onChange={(e) => set("weekday", Number(e.target.value))}>
              {WEEKDAYS.map((d, i) => <option key={d} value={i + 1}>{d}</option>)}
            </select>
          </label>
          <label>Starts<input className="input" type="time" step={300} value={form.start} onChange={(e) => set("start", e.target.value)} required /></label>
          <label>Ends<input className="input" type="time" step={300} value={form.end} onChange={(e) => set("end", e.target.value)} required /></label>
        </div>
        <label>Where <span className="muted">(optional)</span><input className="input" value={form.location} onChange={(e) => set("location", e.target.value)} placeholder="Room, building or link" /></label>
        <div className="form-grid">
          <label>From <span className="muted">(optional)</span><input className="input" type="date" value={form.from} onChange={(e) => set("from", e.target.value)} /></label>
          <label>Until <span className="muted">(optional)</span><input className="input" type="date" value={form.until} onChange={(e) => set("until", e.target.value)} /></label>
        </div>
        <div className="field"><span className="field-label">Colour</span><HuePicker value={form.hue} onChange={(h) => set("hue", h)} allowNone /></div>
        <label>Notes <span className="muted">(optional)</span><textarea className="input textbox" value={form.notes} onChange={(e) => set("notes", e.target.value)} /></label>
        {error ? <p className="form-error" role="alert">{error}</p> : null}
      </form>
    </Modal>
  );
}

export function ModulesDialog({ open, modules, onClose, onChanged }: { open: boolean; modules: TimetableModule[]; onClose: () => void; onChanged: () => void }) {
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [hue, setHue] = useState<Hue>("iris");
  const [error, setError] = useState<string | null>(null);
  const add = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    try { await api.post("/timetable/modules", { code: code.trim(), name: name.trim(), hue }); setCode(""); setName(""); onChanged(); }
    catch (err) { setError(err instanceof ApiError ? err.message : "Could not add the module."); }
  };
  const recolour = async (m: TimetableModule, h: Hue) => { await api.patch(`/timetable/modules/${m.id}`, { hue: h }).catch(() => undefined); onChanged(); };
  const [removing, setRemoving] = useState<TimetableModule | null>(null);
  const remove = async (m: TimetableModule) => {
    setRemoving(null);
    await api.del(`/timetable/modules/${m.id}`).catch(() => undefined);
    onChanged();
  };
  // Removing asks in its own popup, beside this one rather than in it (DEC-138).
  return (<>
    <Modal open={open} onClose={onClose} title="Modules" wide footer={<button type="button" className="btn btn-primary" onClick={onClose}>Done</button>}>
      <ul className="tt-modules">
        {modules.map((m) => (
          <li key={m.id}>
            <span className={`mod-dot hue-${m.hue}`} aria-hidden="true" /><strong>{m.code}</strong><span className="muted">{m.name}</span>
            <HuePicker value={m.hue} onChange={(h) => h && void recolour(m, h)} />
            <button type="button" className="btn btn-sm btn-delete" onClick={() => setRemoving(m)} aria-label={`Remove ${m.code}`}><Icon name="trash" />Remove</button>
          </li>
        ))}
        {!modules.length ? <li className="muted">No modules yet. A module groups classes and gives them a colour.</li> : null}
      </ul>
      <form className="tt-module-add" onSubmit={(e) => void add(e)} aria-label="Add a module">
        <label>Code<input className="input" value={code} onChange={(e) => setCode(e.target.value)} placeholder="NX204" required maxLength={16} /></label>
        <label className="grow">Name<input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="Human–Computer Interaction" required maxLength={80} /></label>
        <div className="field"><span className="field-label">Colour</span><HuePicker value={hue} onChange={(h) => h && setHue(h)} /></div>
        <button type="submit" className="btn btn-primary"><Icon name="plus" />Add module</button>
        {error ? <p className="form-error" role="alert">{error}</p> : null}
      </form>
    </Modal>
    <ConfirmDelete open={open && !!removing} title={`Remove ${removing?.code ?? "the module"}?`} action="Remove module"
      onConfirm={() => { if (removing) void remove(removing); }} onClose={() => setRemoving(null)}>
      <p><strong>{removing?.code} {removing?.name}</strong> is removed. Its classes stay on the timetable, without a module.</p>
    </ConfirmDelete>
  </>);
}
