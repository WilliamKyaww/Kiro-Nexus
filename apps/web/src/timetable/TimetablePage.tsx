// The personal weekly timetable (nexus-refresh, DEC-049), after Temporal's: a Monday-to-Sunday
// grid of classes and personal blocks that repeat each week, with Classes only or Full schedule
// (calendar events too), category and module chips, a person switcher, click-to-add, and drag to
// move or resize. Data lives in the workspace's `.nexus/timetable.json`.
import { useEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useSearchParams } from "react-router";
import {
  TIMETABLE_CATEGORIES, categoryOf, clockMinutes, isClass, localDateOf, localTimeOf,
  type EventsView, type TimetableCategory, type TimetableEntry, type TimetableModule, type TimetableView, type WorkspaceView,
} from "@nexus/schema";
import { api, ApiError } from "../api";
import { Icon } from "../components/Icon";
import { EntryDialog, ModulesDialog, kindLabel } from "./TimetableDialogs";
import { addDays, appliesOn, clock, entryRange, lanes, rangeTitle, snap, weekOf, WEEKDAYS } from "./layout";
import "./timetable.css";

export const timetableKey = ["timetable"] as const;
const categoryLabel: Record<TimetableCategory, string> = {
  classes: "Classes", extracurricular: "Extracurricular", social: "Social", wellbeing: "Wellbeing", life_admin: "Life admin", work: "Work", other: "Other",
};
const HOUR_PX = 48;

interface Drag { id: string; mode: "move" | "resize"; startY: number; startX: number; day: number; start: number; end: number; colWidth: number; moved: boolean }

export function TimetablePage() {
  const client = useQueryClient();
  const [params, setParams] = useSearchParams();
  const workspace = useQuery({ queryKey: ["workspace"], queryFn: () => api.get<WorkspaceView>("/workspace") });
  const zone = workspace.data?.workspace?.timeZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone;
  const [now, setNow] = useState(() => new Date());
  useEffect(() => { const t = setInterval(() => setNow(new Date()), 60_000); return () => clearInterval(t); }, []);
  const today = localDateOf(now.toISOString(), zone);
  const anchor = /^\d{4}-\d{2}-\d{2}$/.test(params.get("date") ?? "") ? params.get("date")! : today;
  const dates = weekOf(anchor);
  const full = params.get("show") === "full";
  const person = params.get("who") ?? "me";
  const [category, setCategory] = useState<TimetableCategory | "all">("all");
  const [modulesOn, setModulesOn] = useState<Set<string>>(new Set());
  const [dialog, setDialog] = useState<{ entry: TimetableEntry | null; weekday: number; start: string } | null>(
    () => (params.get("add") === "1" ? { entry: null, weekday: 1, start: "09:00" } : null));
  const [modulesOpen, setModulesOpen] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [mobileDay, setMobileDay] = useState(() => dates.indexOf(today) >= 0 ? dates.indexOf(today) : 0);

  const data = useQuery({ queryKey: timetableKey, queryFn: () => api.get<TimetableView>("/timetable") });
  const people = useQuery({ queryKey: ["people"], queryFn: () => api.get<{ names: string[] }>("/people") });
  const events = useQuery({
    queryKey: ["events", dates[0], dates[6]], enabled: full,
    queryFn: () => api.get<EventsView>(`/calendar/events?from=${dates[0]}&to=${dates[6]}`),
  });
  const modules = useMemo(() => new Map((data.data?.modules ?? []).map((m) => [m.id, m])), [data.data]);
  const refresh = () => client.invalidateQueries({ queryKey: timetableKey });
  const linkedEntry = params.get("entry");
  useEffect(() => {
    if (linkedEntry && data.data?.entries.some(entry => entry.id === linkedEntry && entry.owner === person && appliesOn(entry, anchor))) {
      setSelected(linkedEntry);
      const day = dates.indexOf(anchor);
      if (day >= 0) setMobileDay(day);
    }
  }, [linkedEntry, data.data, person, anchor]);
  const closeEntry = () => {
    setSelected(null);
    if (linkedEntry) {
      const next = new URLSearchParams(params);
      next.delete("entry");
      setParams(next, { replace: true });
    }
  };

  // The person's entries, narrowed by the category and module chips. Full schedule adds the
  // calendar's events beside them.
  const shown = (data.data?.entries ?? []).filter((e) => e.owner === person
    && (category === "all" || categoryOf(e.kind) === category)
    && (!modulesOn.size || (e.moduleId !== null && modulesOn.has(e.moduleId))));

  // Hours: 07–22, widened to fit what is shown.
  let first = 7, last = 22;
  for (const e of shown) { first = Math.min(first, Math.floor(clockMinutes(e.start) / 60)); last = Math.max(last, Math.ceil(clockMinutes(e.end) / 60)); }
  const hours = Array.from({ length: last - first }, (_, i) => first + i);
  // Fit week (Will, 2 December): the whole range on screen at once, or the usual scrolling grid.
  const [fit, setFit] = useState(() => { try { return localStorage.getItem("nexus.timetable.fit") === "1"; } catch { return false; } });
  const [fitPx, setFitPx] = useState(HOUR_PX);
  const hourPx = fit ? fitPx : HOUR_PX;
  const toggleFit = () => setFit((on) => { try { localStorage.setItem("nexus.timetable.fit", on ? "0" : "1"); } catch { /* private mode */ } return !on; });
  const top = (m: number) => ((m - first * 60) / 60) * hourPx;

  // Scroll to 08:00 on open.
  const scroller = useRef<HTMLDivElement>(null);
  useEffect(() => { if (scroller.current) scroller.current.scrollTop = fit ? 0 : Math.max(0, (8 - first) * HOUR_PX - 8); }, [first, data.isSuccess, fit]);
  // In fit mode an hour is the height left below the day headings, shared by the hours shown.
  useEffect(() => {
    const box = scroller.current;
    if (!fit || !box) return;
    const measure = () => {
      const head = grid.current?.querySelector<HTMLElement>(".tt-dayhead")?.offsetHeight ?? 62;
      setFitPx(Math.max(14, Math.floor((box.clientHeight - head - 2) / Math.max(1, hours.length))));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(box);
    return () => ro.disconnect();
  }, [fit, hours.length, full]);

  // Drag to move (whole block) or resize (bottom edge), snapped to 15 minutes.
  const [drag, setDrag] = useState<Drag | null>(null);
  const grid = useRef<HTMLDivElement>(null);
  const onPointerDown = (e: ReactPointerEvent, entry: TimetableEntry, mode: Drag["mode"]) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    const col = grid.current?.querySelector<HTMLElement>(".tt-day");
    (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
    const [start, end] = entryRange(entry);
    setDrag({ id: entry.id, mode, startY: e.clientY, startX: e.clientX, day: entry.weekday, start, end, colWidth: col?.offsetWidth ?? 120, moved: false });
  };
  const preview = (d: Drag, x: number, y: number) => {
    const dm = snap(((y - d.startY) / hourPx) * 60);
    if (d.mode === "resize") return { day: d.day, start: d.start, end: Math.max(d.start + 15, snap(d.end + dm)) };
    const dd = Math.round((x - d.startX) / d.colWidth);
    const length = d.end - d.start;
    const start = Math.max(0, Math.min(24 * 60 - length, d.start + dm));
    return { day: Math.min(7, Math.max(1, d.day + dd)), start, end: start + length };
  };
  const [ghost, setGhost] = useState<{ day: number; start: number; end: number } | null>(null);
  const onPointerMove = (e: ReactPointerEvent) => {
    if (!drag) return;
    const p = preview(drag, e.clientX, e.clientY);
    if (Math.abs(e.clientY - drag.startY) > 3 || Math.abs(e.clientX - drag.startX) > 3) setDrag({ ...drag, moved: true });
    setGhost(p);
  };
  const onPointerUp = async (e: ReactPointerEvent) => {
    if (!drag) return;
    const d = drag;
    const p = preview(d, e.clientX, e.clientY);
    setDrag(null);
    setGhost(null);
    const entry = data.data?.entries.find((x) => x.id === d.id);
    if (!entry) return;
    if (!d.moved) { setSelected(entry.id); return; }
    if (p.day === entry.weekday && clock(p.start) === entry.start && clock(p.end) === entry.end) return;
    try {
      await api.patch(`/timetable/entries/${entry.id}`, { baseRevision: entry.revision, patch: { weekday: p.day, start: clock(p.start), end: clock(Math.min(p.end, 24 * 60 - 1)) } });
      setMessage(`Moved ${entry.title} to ${WEEKDAYS[p.day - 1]} ${clock(p.start)}–${clock(p.end)}.`);
    } catch (err) { setMessage(err instanceof ApiError ? err.message : "Could not move it."); }
    await refresh();
  };

  const remove = async (entry: TimetableEntry) => {
    try { await api.del(`/timetable/entries/${entry.id}?baseRevision=${entry.revision}`); setMessage(`Deleted ${entry.title}.`); } catch (e) { setMessage(e instanceof ApiError ? e.message : "Could not delete it."); }
    setSelected(null);
    await refresh();
  };
  const addSample = async () => {
    try { await api.post("/timetable/sample"); setMessage("Added a fictional sample week. Edit or delete anything."); } catch (e) { setMessage(e instanceof ApiError ? e.message : "Could not add the sample."); }
    await refresh();
  };

  const go = (date: string) => { const next = new URLSearchParams(params); next.set("date", date); setParams(next, { replace: true }); };
  const setShow = (v: "classes" | "full") => { const next = new URLSearchParams(params); if (v === "full") next.set("show", "full"); else next.delete("show"); setParams(next, { replace: true }); };
  const setPerson = (v: string) => { const next = new URLSearchParams(params); if (v === "me") next.delete("who"); else next.set("who", v); setParams(next, { replace: true }); };
  const owners = ["me", ...new Set([...(people.data?.names ?? []), ...(data.data?.entries ?? []).map((e) => e.owner)].filter((n) => n !== "me"))];
  const usedModules = (data.data?.modules ?? []).filter((m) => (data.data?.entries ?? []).some((e) => e.moduleId === m.id && e.owner === person));
  const empty = data.isSuccess && !(data.data.entries ?? []).some((e) => e.owner === person);
  const selectedEntry = selected ? data.data?.entries.find((e) => e.id === selected) ?? null : null;
  const zoneEvents = (date: string) => (events.data?.events ?? []).filter((ev) => "dateTime" in ev.start && localDateOf(ev.start.dateTime, zone) === date);
  const allDay = (date: string) => (events.data?.events ?? []).filter((ev) => "date" in ev.start && ev.start.date <= date && (!ev.end || !("date" in ev.end) || ev.end.date >= date));
  const nowMin = clockMinutes(localTimeOf(now, zone));

  return (
    <section className="page tt-page view-flush" aria-labelledby="tt-h">
      <header className="tt-head">
        <div className="tt-nav">
          <button type="button" className="icon-btn icon-btn-line" onClick={() => go(addDays(anchor, -7))} aria-label="Previous week"><Icon name="chevron-left" /></button>
          <button type="button" className="btn" data-tip="Back to the current week" onClick={() => go(today)} disabled={dates.includes(today)}>This week</button>
          <button type="button" className="icon-btn icon-btn-line" onClick={() => go(addDays(anchor, 7))} aria-label="Next week"><Icon name="chevron-right" /></button>
          <h1 id="tt-h">{rangeTitle(dates)}</h1>
        </div>
        <div className="tt-actions">
          <div className="seg" role="group" aria-label="Show">
            <button type="button" data-tip="Classes and personal blocks only" aria-pressed={!full} onClick={() => setShow("classes")}><Icon name="timetable" /> Timetable only</button>
            <button type="button" data-tip="Add calendar events and issue due dates" aria-pressed={full} onClick={() => setShow("full")}><Icon name="calendar" /> Full schedule</button>
          </div>
          <label className={`fpill tt-person${person !== "me" ? " is-set" : ""}`}><span className="visually-hidden">Whose timetable</span>
            <select value={person} onChange={(e) => setPerson(e.target.value)}>
              {owners.map((o) => <option key={o} value={o}>{o === "me" ? "Me" : o}</option>)}
            </select>
            <Icon name="chevron-down" className="fpill-chev" />
          </label>
          <button type="button" className={`btn${fit ? " is-on" : ""}`} aria-pressed={fit} onClick={toggleFit}
            data-tip={fit ? "Back to the scrolling view" : "The whole week on screen, without scrolling"}><Icon name="fit" />Fit week</button>
          <button type="button" className="btn" data-tip="Module codes, names and colours" onClick={() => setModulesOpen(true)}>Modules</button>
          <button type="button" className="btn btn-primary" onClick={() => setDialog({ entry: null, weekday: dates.includes(today) ? ((dates.indexOf(today) + 1)) : 1, start: "09:00" })}><Icon name="plus" /> Add class</button>
        </div>
      </header>
      <div className="tt-chips" role="group" aria-label="Filter">
        <button type="button" className={`fchip${category === "all" ? " is-on" : ""}`} aria-pressed={category === "all"} onClick={() => setCategory("all")}>All</button>
        {TIMETABLE_CATEGORIES.filter((c) => c !== "other").map((c) => (
          <button key={c} type="button" className={`fchip${category === c ? " is-on" : ""}`} aria-pressed={category === c} onClick={() => setCategory(category === c ? "all" : c)}>{categoryLabel[c]}</button>
        ))}
        {usedModules.length ? <span className="tt-chip-sep" aria-hidden="true" /> : null}
        {usedModules.map((m) => (
          <button key={m.id} type="button" className={`fchip fchip-mod hue-${m.hue}${modulesOn.has(m.id) ? " is-on" : ""}`} aria-pressed={modulesOn.has(m.id)} title={m.name}
            onClick={() => setModulesOn((s) => { const n = new Set(s); if (n.has(m.id)) n.delete(m.id); else n.add(m.id); return n; })}>
            <span className="mod-dot" aria-hidden="true" />{m.code}
          </button>
        ))}
      </div>
      {message ? <p className="status-line" role="status">{message}<button type="button" className="icon-btn" aria-label="Dismiss" onClick={() => setMessage(null)}><Icon name="x" /></button></p> : null}
      {data.data?.problem ? <p className="form-error" role="alert">{data.data.problem}</p> : null}
      {empty ? (
        <div className="tt-empty" role="note">
          <Icon name="sparkle" />
          <p><strong>{person === "me" ? "Your timetable is empty." : `${person} has no timetable yet.`}</strong> Add a class, click any time below, or start from a fictional sample week.</p>
          <button type="button" className="btn btn-primary btn-sm" onClick={() => setDialog({ entry: null, weekday: 1, start: "09:00" })}><Icon name="plus" /> Add class</button>
          {person === "me" ? <button type="button" className="btn btn-primary btn-sm" onClick={() => void addSample()}><Icon name="plus" />Add a sample week</button> : null}
        </div>
      ) : null}

      <div className="tt-daypick" role="group" aria-label="Day">
        {dates.map((d, i) => <button key={d} type="button" className={`btn btn-sm${d === today ? " is-today" : ""}`} aria-pressed={i === mobileDay} onClick={() => setMobileDay(i)}>{WEEKDAYS[i]!.slice(0, 3)} {Number(d.slice(-2))}</button>)}
      </div>

      <div className={`tt-scroll${fit ? " is-fit" : ""}`} ref={scroller}>
        <div className={`tt-grid${drag ? " is-dragging" : ""}${fit && hourPx < 34 ? " is-compact" : ""}`} ref={grid} style={{ "--hours": hours.length, "--hour-px": `${hourPx}px` } as CSSProperties}
          onPointerMove={onPointerMove} onPointerUp={(e) => void onPointerUp(e)} role="grid" aria-label="Week timetable">
          <div className="tt-corner" />
          {dates.map((d, i) => (
            <div key={d} className={`tt-dayhead${d === today ? " is-today" : ""}${i === mobileDay ? " is-mobile" : ""}`} role="columnheader">
              <span className="tt-dow">{WEEKDAYS[i]!.slice(0, 3).toUpperCase()}</span>
              <span className="tt-dom">{Number(d.slice(-2))}</span>
              {full ? <div className="tt-allday">{allDay(d).map((ev) => <span key={ev.id} className="tt-allday-chip" title={ev.title}>{ev.title}</span>)}</div> : null}
            </div>
          ))}
          <ol className="tt-hours" aria-hidden="true">{hours.map((h) => <li key={h}>{clock(h * 60)}</li>)}</ol>
          {dates.map((d, i) => {
            const weekday = i + 1;
            const blocks = lanes(shown.filter((e) => appliesOn(e, d)), entryRange, (e) => e.id);
            const evBlocks = full ? lanes(zoneEvents(d), (ev) => {
              const s = "dateTime" in ev.start ? clockMinutes(localTimeOf(ev.start.dateTime, zone)) : 0;
              const e2 = ev.end && "dateTime" in ev.end ? clockMinutes(localTimeOf(ev.end.dateTime, zone)) : s + 30;
              return [s, e2 > s ? e2 : s + 30];
            }, (ev) => ev.id) : [];
            return (
              <div key={d} className={`tt-day${d === today ? " is-today" : ""}${i === mobileDay ? " is-mobile" : ""}`} role="gridcell" aria-label={`${WEEKDAYS[i]} ${Number(d.slice(-2))}`}>
                {hours.map((h) => (
                  <button key={h} type="button" className="tt-slot" tabIndex={-1} aria-label={`Add at ${clock(h * 60)} on ${WEEKDAYS[i]}`}
                    onClick={(e) => { const half = (e.nativeEvent.offsetY > hourPx / 2) ? 30 : 0; setDialog({ entry: null, weekday, start: clock(h * 60 + half) }); }} />
                ))}
                {d === today && nowMin >= first * 60 && nowMin < last * 60 ? <div className="tt-now" style={{ top: top(nowMin) }} role="img" aria-label={`Now ${clock(nowMin)}`} /> : null}
                {evBlocks.map(({ item: ev, start, end, lane, lanes: n }) => (
                  <div key={`ev-${ev.id}`} className="tt-block tt-event" style={{ top: top(start), height: Math.max(18, top(end) - top(start)), left: `calc(${(lane / n) * 100}% + 2px)`, width: `calc(${100 / n}% - 4px)` }} title={ev.title}>
                    <strong>{ev.title}</strong><span>{clock(start)} – {clock(end)}</span>
                  </div>
                ))}
                {blocks.map(({ item: e, start, end, lane, lanes: n }) => {
                  const m = e.moduleId ? modules.get(e.moduleId) : undefined;
                  const hue = e.hue ?? m?.hue ?? (isClass(e.kind) ? "iris" : "teal");
                  const g = ghost && drag?.id === e.id ? ghost : null;
                  const s = g ? g.start : start;
                  const en = g ? g.end : end;
                  const dayShift = g ? g.day - weekday : 0;
                  return (
                    <div
                      key={e.id} className={`tt-block hue-${hue}${isClass(e.kind) ? " is-class" : " is-personal"}${en - s < 45 ? " is-short" : ""}${selected === e.id ? " is-selected" : ""}${g ? " is-ghost" : ""}`}
                      style={{ top: top(s), height: Math.max(20, top(en) - top(s)), left: `calc(${(lane / n) * 100}% + 2px)`, width: `calc(${100 / n}% - 4px)`, transform: dayShift ? `translateX(calc(${dayShift} * (100% * ${n} + 4px)))` : undefined }}
                      role="button" tabIndex={0} aria-label={`${e.title}, ${WEEKDAYS[e.weekday - 1]} ${e.start} to ${e.end}`}
                      onPointerDown={(ev) => onPointerDown(ev, e, "move")}
                      onKeyDown={(ev) => { if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); setSelected(e.id); } }}
                    >
                      <strong className="tt-title">{e.title}</strong>
                      <span className="tt-time">{clock(s)} – {clock(en)}</span>
                      {en - s >= 60 ? <span className="tt-meta">{kindLabel[e.kind]}{e.location ? ` · ${e.location}` : ""}</span> : null}
                      <span className="tt-resize" aria-hidden="true" onPointerDown={(ev) => onPointerDown(ev, e, "resize")} />
                    </div>
                  );
                })}
              </div>
            );
          })}
        </div>
      </div>

      {selectedEntry ? (
        <EntryDetails entry={selectedEntry} module={selectedEntry.moduleId ? modules.get(selectedEntry.moduleId) ?? null : null}
          onClose={closeEntry} onEdit={() => { setDialog({ entry: selectedEntry, weekday: selectedEntry.weekday, start: selectedEntry.start }); closeEntry(); }} onDelete={() => void remove(selectedEntry)} />
      ) : null}
      <EntryDialog open={!!dialog} entry={dialog?.entry ?? null} weekday={dialog?.weekday ?? 1} start={dialog?.start ?? "09:00"} owner={person}
        modules={data.data?.modules ?? []} owners={owners} onClose={() => setDialog(null)} onSaved={(text) => { setMessage(text); void refresh(); }} />
      <ModulesDialog open={modulesOpen} modules={data.data?.modules ?? []} onClose={() => setModulesOpen(false)} onChanged={() => void refresh()} />
    </section>
  );
}

function EntryDetails({ entry, module, onClose, onEdit, onDelete }: { entry: TimetableEntry; module: TimetableModule | null; onClose: () => void; onEdit: () => void; onDelete: () => void }) {
  const [confirm, setConfirm] = useState(false);
  return (
    <aside className="tt-details" role="dialog" aria-label={entry.title}>
      <header><h2>{entry.title}</h2><button type="button" className="icon-btn" onClick={onClose} aria-label="Close"><Icon name="x" /></button></header>
      <p className="muted">{WEEKDAYS[entry.weekday - 1]}s, {entry.start} – {entry.end}{entry.from || entry.until ? ` · ${entry.from ?? "…"} to ${entry.until ?? "…"}` : " · every week"}</p>
      <dl>
        <dt>Type</dt><dd>{kindLabel[entry.kind]}</dd>
        {module ? <><dt>Module</dt><dd><span className={`mod-dot hue-${module.hue}`} aria-hidden="true" /> {module.code} · {module.name}</dd></> : null}
        {entry.location ? <><dt>Where</dt><dd>{entry.location}</dd></> : null}
        <dt>Whose</dt><dd>{entry.owner === "me" ? "Me" : entry.owner}</dd>
        {entry.notes ? <><dt>Notes</dt><dd className="tt-notes">{entry.notes}</dd></> : null}
      </dl>
      <footer>
        {confirm ? <><span>Delete this entry?</span><button type="button" className="btn btn-sm btn-danger" onClick={onDelete}>Delete</button><button type="button" className="btn btn-sm" onClick={() => setConfirm(false)}>Keep</button></>
          : <><button type="button" className="btn btn-sm btn-primary" onClick={onEdit}>Edit</button><button type="button" className="btn btn-sm" onClick={() => setConfirm(true)}>Delete</button></>}
      </footer>
    </aside>
  );
}
