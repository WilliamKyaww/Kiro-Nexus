// The personal weekly timetable (nexus-refresh, DEC-049), after Temporal's: a Monday-to-Sunday
// grid of classes and personal blocks that repeat each week, with Classes only or Full schedule
// (calendar events too), category and module chips, a person switcher, click-to-add, and drag to
// move or resize. Data lives in the workspace's `.nexus/timetable.json`.
import { useEffect, useMemo, useRef, useState, type CSSProperties, type FormEvent, type PointerEvent as ReactPointerEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useSearchParams } from "react-router";
import {
  TIMETABLE_CATEGORIES, blockHue, blockLabel, categoryOf, clockMinutes, formatWeeks, isClass, localDateOf, localTimeOf, teachingWeek, weekdayOf,
  type EventsView, type TimetableCategory, type TimetableEntry, type TimetableLook, type TimetableModule, type TimetableTerm, type TimetableView, type WorkspaceView,
} from "@nexus/schema";
import { api, ApiError } from "../api";
import { Icon } from "../components/Icon";
import { ConfirmDelete } from "../components/ConfirmDelete";
import { Modal } from "../components/Modal";
import { EntryDialog, ModulesDialog } from "./TimetableDialogs";
import { addDays, appliesOn, clock, entryRange, lanes, rangeTitle, snap, WEEKDAYS } from "./layout";
import { clockText, usePreferences, weekDates } from "../prefs/preferences";
import "./timetable.css";
import { timetableCards, timetableKey } from "./timetableActions";
import { notify } from "../shell/actionCards";

export { timetableKey };
const categoryLabel: Record<TimetableCategory, string> = {
  classes: "Classes", extracurricular: "Extracurricular", social: "Social", wellbeing: "Wellbeing", life_admin: "Life admin", work: "Work", other: "Other",
};
const HOUR_PX = 48;

interface Drag { id: string; date: string; mode: "move" | "resize"; startY: number; startX: number; day: number; column: number; start: number; end: number; colWidth: number; moved: boolean }

export function TimetablePage() {
  const client = useQueryClient();
  const [params, setParams] = useSearchParams();
  const workspace = useQuery({ queryKey: ["workspace"], queryFn: () => api.get<WorkspaceView>("/workspace") });
  const zone = workspace.data?.workspace?.timeZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone;
  const [now, setNow] = useState(() => new Date());
  useEffect(() => { const t = setInterval(() => setNow(new Date()), 60_000); return () => clearInterval(t); }, []);
  const today = localDateOf(now.toISOString(), zone);
  const anchor = /^\d{4}-\d{2}-\d{2}$/.test(params.get("date") ?? "") ? params.get("date")! : today;
  // The week starts on Settings' first day, and leaves out the weekend when Settings says (DEC-143).
  const prefs = usePreferences();
  const tt = prefs.timetable;
  const week = weekDates(anchor, prefs.weekStart);
  const dates = tt.weekends ? week : week.filter((d) => weekdayOf(d) <= 5);
  const full = params.get("show") === "full";
  const person = params.get("who") ?? "me";
  const [category, setCategory] = useState<TimetableCategory | "all">("all");
  const [modulesOn, setModulesOn] = useState<Set<string>>(new Set());
  // Adding (with a copy's fields when duplicating) or editing an entry.
  const [dialog, setDialog] = useState<{ entry: TimetableEntry | null; copy?: TimetableEntry; weekday: number; start: string } | null>(
    () => (params.get("add") === "1" ? { entry: null, weekday: weekdayOf(dates[0] ?? anchor), start: "09:00" } : null));
  const [modulesOpen, setModulesOpen] = useState(false);
  // The block whose popup is open, and the date it was opened on.
  const [selected, setSelected] = useState<{ id: string; date: string } | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [mobileDay, setMobileDay] = useState(() => dates.indexOf(today) >= 0 ? dates.indexOf(today) : 0);

  const data = useQuery({ queryKey: timetableKey, queryFn: () => api.get<TimetableView>("/timetable") });
  const people = useQuery({ queryKey: ["people"], queryFn: () => api.get<{ names: string[] }>("/people") });
  const events = useQuery({
    queryKey: ["events", dates[0], dates[6]], enabled: full,
    queryFn: () => api.get<EventsView>(`/calendar/events?from=${dates[0]}&to=${dates[6]}`),
  });
  const modules = useMemo(() => new Map((data.data?.modules ?? []).map((m) => [m.id, m])), [data.data]);
  // The workspace's terms number the weeks, and its types name and colour the blocks (DEC-144).
  const terms = data.data?.terms ?? [];
  const look = data.data ?? { types: [], kinds: {} };
  const weeksShown = dates.map((d) => teachingWeek(d, terms));
  const teaching = weeksShown.find((w) => w && w.week !== null) ?? weeksShown.find((w) => w) ?? null;
  const refresh = () => client.invalidateQueries({ queryKey: timetableKey });
  const cards = timetableCards(client);
  const linkedEntry = params.get("entry");
  useEffect(() => {
    if (linkedEntry && data.data?.entries.some(entry => entry.id === linkedEntry && entry.owner === person && appliesOn(entry, anchor, data.data?.terms))) {
      setSelected({ id: linkedEntry, date: anchor });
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

  // Hours: Settings' (07–22 unless changed), widened to fit what is shown.
  let first = tt.dayStart, last = tt.dayEnd;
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
  const onPointerDown = (e: ReactPointerEvent, entry: TimetableEntry, mode: Drag["mode"], date: string) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    const col = grid.current?.querySelector<HTMLElement>(".tt-day");
    (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
    const [start, end] = entryRange(entry);
    setDrag({ id: entry.id, date, mode, startY: e.clientY, startX: e.clientX, day: entry.weekday, column: Math.max(0, dates.indexOf(date)), start, end, colWidth: col?.offsetWidth ?? 120, moved: false });
  };
  // Snapped to Settings' time interval (15 minutes unless changed).
  const step = tt.interval;
  const preview = (d: Drag, x: number, y: number) => {
    const dm = snap(((y - d.startY) / hourPx) * 60, step);
    if (d.mode === "resize") return { day: d.day, start: d.start, end: Math.max(d.start + Math.min(step, 15), snap(d.end + dm, step)) };
    const dd = Math.round((x - d.startX) / d.colWidth);
    const length = d.end - d.start;
    const start = Math.max(0, Math.min(24 * 60 - length, d.start + dm));
    // Across the columns shown, in their order, so a hidden weekend or a Sunday start is right.
    const column = Math.min(dates.length - 1, Math.max(0, d.column + dd));
    return { day: weekdayOf(dates[column]!), start, end: start + length };
  };
  const [ghost, setGhost] = useState<{ day: number; start: number; end: number } | null>(null);
  // Where a click would add a block: the part of the hour under the pointer, at Settings' interval
  // (the half hour at the usual 15 or 30 minutes), for the default length, as the form fills it in
  // (Will, 4 December 2026: the mark slides down in the lower half of an hour).
  const [aim, setAim] = useState<{ date: string; start: number } | null>(null);
  const slotStep = step === 60 ? 60 : step >= 15 ? 30 : step;
  const slotOffset = (y: number, height: number) => (slotStep >= 60 ? 0 : Math.min(60 - slotStep, Math.floor((y / height) * 60 / slotStep) * slotStep));
  const length = tt.blockLength;
  const aimAt = (e: ReactPointerEvent, date: string) => {
    const slot = drag ? null : (e.target as HTMLElement).closest<HTMLElement>(".tt-slot");
    const hour = slot ? Number(slot.dataset.hour) : NaN;
    if (!slot || Number.isNaN(hour)) { setAim(null); return; }
    const start = hour * 60 + slotOffset(e.clientY - slot.getBoundingClientRect().top, slot.offsetHeight);
    setAim(a => (a?.date === date && a.start === start ? a : { date, start }));
  };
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
    if (!d.moved) { setSelected({ id: entry.id, date: d.date }); return; }
    if (p.day === entry.weekday && clock(p.start) === entry.start && clock(p.end) === entry.end) return;
    try {
      const after = { weekday: p.day, start: clock(p.start), end: clock(Math.min(p.end, 24 * 60 - 1)) };
      await api.patch(`/timetable/entries/${entry.id}`, { baseRevision: entry.revision, patch: after });
      // A corner card says where it went, with Undo (DEC-131); the line here is for problems.
      cards.changed(entry.id, `Moved “${entry.title}” to ${WEEKDAYS[p.day - 1]} ${after.start}–${after.end}`, { weekday: entry.weekday, start: entry.start, end: entry.end }, after);
    } catch (err) { setMessage(err instanceof ApiError ? err.message : "Could not move it."); }
    await refresh();
  };

  const remove = async (entry: TimetableEntry) => {
    try { await api.del(`/timetable/entries/${entry.id}?baseRevision=${entry.revision}`); cards.deleted(entry); } catch (e) { setMessage(e instanceof ApiError ? e.message : "Could not delete it."); }
    closeEntry();
    await refresh();
  };
  const addSample = async () => {
    try { await api.post("/timetable/sample"); notify("Added a fictional sample week. Edit or delete anything."); } catch (e) { setMessage(e instanceof ApiError ? e.message : "Could not add the sample."); }
    await refresh();
  };

  const go = (date: string) => { const next = new URLSearchParams(params); next.set("date", date); setParams(next, { replace: true }); };
  const setShow = (v: "classes" | "full") => { const next = new URLSearchParams(params); if (v === "full") next.set("show", "full"); else next.delete("show"); setParams(next, { replace: true }); };
  const setPerson = (v: string) => { const next = new URLSearchParams(params); if (v === "me") next.delete("who"); else next.set("who", v); setParams(next, { replace: true }); };
  const owners = ["me", ...new Set([...(people.data?.names ?? []), ...(data.data?.entries ?? []).map((e) => e.owner)].filter((n) => n !== "me"))];
  const usedModules = (data.data?.modules ?? []).filter((m) => (data.data?.entries ?? []).some((e) => e.moduleId === m.id && e.owner === person));
  const empty = data.isSuccess && !(data.data.entries ?? []).some((e) => e.owner === person);
  const selectedEntry = selected ? data.data?.entries.find((e) => e.id === selected.id) ?? null : null;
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
          {teaching ? <span className="tt-week" data-tip={`${teaching.term.name}, from Settings' term dates`}>{teaching.week === null ? "Break" : `Week ${teaching.week}`}</span> : null}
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
          <button type="button" className="btn btn-primary" onClick={() => setDialog({ entry: null, weekday: weekdayOf(dates.includes(today) ? today : dates[0]!), start: "09:00" })}><Icon name="plus" /> Add class</button>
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
          <button type="button" className="btn btn-primary btn-sm" onClick={() => setDialog({ entry: null, weekday: weekdayOf(dates[0]!), start: "09:00" })}><Icon name="plus" /> Add class</button>
          {person === "me" ? <button type="button" className="btn btn-primary btn-sm" onClick={() => void addSample()}><Icon name="plus" />Add a sample week</button> : null}
        </div>
      ) : null}

      <div className="tt-daypick" role="group" aria-label="Day">
        {dates.map((d, i) => <button key={d} type="button" className={`btn btn-sm${d === today ? " is-today" : ""}`} aria-pressed={i === mobileDay} onClick={() => setMobileDay(i)}>{WEEKDAYS[weekdayOf(d) - 1]!.slice(0, 3)} {Number(d.slice(-2))}</button>)}
      </div>

      <div className={`tt-scroll${fit ? " is-fit" : ""}`} ref={scroller}>
        <div className={`tt-grid${drag ? " is-dragging" : ""}${fit && hourPx < 34 ? " is-compact" : ""}`} ref={grid} style={{ "--hours": hours.length, "--hour-px": `${hourPx}px`, "--days": dates.length } as CSSProperties}
          onPointerMove={onPointerMove} onPointerUp={(e) => void onPointerUp(e)} role="grid" aria-label="Week timetable">
          <div className="tt-corner" />
          {dates.map((d, i) => (
            <div key={d} className={`tt-dayhead${d === today ? " is-today" : ""}${i === mobileDay ? " is-mobile" : ""}`} role="columnheader">
              <span className="tt-dow">{WEEKDAYS[weekdayOf(d) - 1]!.slice(0, 3).toUpperCase()}</span>
              <span className="tt-dom">{Number(d.slice(-2))}</span>
              {full ? <div className="tt-allday">{allDay(d).map((ev) => <span key={ev.id} className="tt-allday-chip" title={ev.title}>{ev.title}</span>)}</div> : null}
            </div>
          ))}
          <ol className="tt-hours" aria-hidden="true">{hours.map((h) => <li key={h}>{clockText(h * 60)}</li>)}</ol>
          {dates.map((d, i) => {
            const weekday = weekdayOf(d);
            const blocks = lanes(shown.filter((e) => appliesOn(e, d, terms)), entryRange, (e) => e.id);
            const evBlocks = full ? lanes(zoneEvents(d), (ev) => {
              const s = "dateTime" in ev.start ? clockMinutes(localTimeOf(ev.start.dateTime, zone)) : 0;
              const e2 = ev.end && "dateTime" in ev.end ? clockMinutes(localTimeOf(ev.end.dateTime, zone)) : s + 30;
              return [s, e2 > s ? e2 : s + 30];
            }, (ev) => ev.id) : [];
            return (
              <div key={d} className={`tt-day${d === today ? " is-today" : ""}${i === mobileDay ? " is-mobile" : ""}`} role="gridcell" aria-label={`${WEEKDAYS[weekday - 1]} ${Number(d.slice(-2))}`}
                onPointerMove={(e) => aimAt(e, d)} onPointerLeave={() => setAim(null)}>
                {hours.map((h) => (
                  <button key={h} type="button" className="tt-slot" tabIndex={-1} data-hour={h} aria-label={`Add at ${clockText(h * 60)} on ${WEEKDAYS[weekday - 1]}`}
                    onClick={(e) => { const part = slotOffset(e.nativeEvent.offsetY, hourPx); setAim(null); setDialog({ entry: null, weekday, start: clock(h * 60 + part) }); }} />
                ))}
                {aim?.date === d && !drag ? (
                  <div className="tt-aim" aria-hidden="true" style={{ top: top(aim.start), height: top(Math.min(aim.start + length, last * 60)) - top(aim.start) }}>
                    <span>{clockText(aim.start)} – {clockText(Math.min(23 * 60 + 59, aim.start + length))}</span>
                  </div>
                ) : null}
                {d === today && nowMin >= first * 60 && nowMin < last * 60 ? <div className="tt-now" style={{ top: top(nowMin) }} role="img" aria-label={`Now ${clockText(nowMin)}`} /> : null}
                {evBlocks.map(({ item: ev, start, end, lane, lanes: n }) => (
                  <div key={`ev-${ev.id}`} className="tt-block tt-event" style={{ top: top(start), height: Math.max(18, top(end) - top(start)), left: `calc(${(lane / n) * 100}% + 2px)`, width: `calc(${100 / n}% - 4px)` }} title={ev.title}>
                    <strong>{ev.title}</strong><span>{clockText(start)} – {clockText(end)}</span>
                  </div>
                ))}
                {blocks.map(({ item: e, start, end, lane, lanes: n }) => {
                  const m = e.moduleId ? modules.get(e.moduleId) : undefined;
                  const hue = blockHue(e, m, look, tt.colourBy);
                  const g = ghost && drag?.id === e.id ? ghost : null;
                  const s = g ? g.start : start;
                  const en = g ? g.end : end;
                  const dayShift = g ? dates.findIndex((x) => weekdayOf(x) === g.day) - i : 0;
                  return (
                    <div
                      key={e.id} className={`tt-block hue-${hue}${isClass(e.kind) ? " is-class" : " is-personal"}${en - s < 45 ? " is-short" : ""}${selected?.id === e.id ? " is-selected" : ""}${g ? " is-ghost" : ""}`}
                      style={{ top: top(s), height: Math.max(20, top(en) - top(s)), left: `calc(${(lane / n) * 100}% + 2px)`, width: `calc(${100 / n}% - 4px)`, transform: dayShift ? `translateX(calc(${dayShift} * (100% * ${n} + 4px)))` : undefined }}
                      role="button" tabIndex={0} aria-label={`${e.title}, ${WEEKDAYS[e.weekday - 1]} ${e.start} to ${e.end}`}
                      onPointerDown={(ev) => onPointerDown(ev, e, "move", d)}
                      onKeyDown={(ev) => { if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); setSelected({ id: e.id, date: d }); } }}
                    >
                      <strong className="tt-title">{e.title}</strong>
                      <span className="tt-time">{clockText(s)} – {clockText(en)}</span>
                      {en - s >= 60 ? <span className="tt-meta">{blockLabel(e, look)}{e.location ? ` · ${e.location}` : ""}</span> : null}
                      <span className="tt-resize" aria-hidden="true" onPointerDown={(ev) => onPointerDown(ev, e, "resize", d)} />
                    </div>
                  );
                })}
              </div>
            );
          })}
        </div>
      </div>

      <EntryDetails entry={selectedEntry} date={selected?.date ?? anchor} module={selectedEntry?.moduleId ? modules.get(selectedEntry.moduleId) ?? null : null} onClose={closeEntry}
        look={look} terms={terms} colourBy={tt.colourBy}
        onEdit={() => { if (selectedEntry) { setDialog({ entry: selectedEntry, weekday: selectedEntry.weekday, start: selectedEntry.start }); closeEntry(); } }}
        onDuplicate={() => { if (selectedEntry) { setDialog({ entry: null, copy: selectedEntry, weekday: selectedEntry.weekday, start: selectedEntry.start }); closeEntry(); } }}
        onDelete={() => { if (selectedEntry) void remove(selectedEntry); }} onSaved={refresh} />
      <EntryDialog open={!!dialog} entry={dialog?.entry ?? null} copy={dialog?.copy ?? null} weekday={dialog?.weekday ?? 1} start={dialog?.start ?? "09:00"} owner={person}
        modules={data.data?.modules ?? []} owners={owners} types={data.data?.types ?? []} kinds={data.data?.kinds ?? {}} hasTerms={terms.length > 0} length={length}
        onClose={() => setDialog(null)} onSaved={() => void refresh()} />
      <ModulesDialog open={modulesOpen} modules={data.data?.modules ?? []} onClose={() => setModulesOpen(false)} onChanged={() => void refresh()} />
    </section>
  );
}

const longDate = (date: string) => new Date(`${date}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
const dayMonth = (date: string, withYear: boolean) => new Date(`${date}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", ...(withYear ? { year: "numeric" } : {}), timeZone: "UTC" });
const lengthOf = (minutes: number) => {
  const hours = Math.floor(minutes / 60), rest = minutes % 60;
  return hours ? `${hours} hour${hours > 1 ? "s" : ""}${rest ? ` ${rest} min` : ""}` : `${rest} min`;
};
const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * A block's popup (Will, 3 December, DEC-124), after Temporal's: its kind, category and Weekly as
 * chips; the day it was opened on, its times and length; how it repeats and which week of its
 * dates this is; its module, place and person; its notes, added or edited in place; and Delete,
 * Duplicate and Edit at the foot.
 */
function EntryDetails({ entry, date, module, look, terms, colourBy, onClose, onEdit, onDuplicate, onDelete, onSaved }: {
  entry: TimetableEntry | null; date: string; module: TimetableModule | null;
  look: TimetableLook; terms: TimetableTerm[]; colourBy: "module" | "type";
  onClose: () => void; onEdit: () => void; onDuplicate: () => void; onDelete: () => void; onSaved: () => Promise<unknown>;
}) {
  const [shown, setShown] = useState(entry?.id);
  const [confirm, setConfirm] = useState(false);
  const [draft, setDraft] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  if (shown !== entry?.id) { setShown(entry?.id); setConfirm(false); setDraft(null); setError(null); }
  const saveNotes = async (event: FormEvent) => {
    event.preventDefault();
    if (!entry || draft === null) return;
    setSaving(true);
    setError(null);
    try {
      await api.patch(`/timetable/entries/${entry.id}`, { baseRevision: entry.revision, patch: { notes: draft.trim() || null } });
      await onSaved();
      setDraft(null);
    } catch (err) { setError(err instanceof ApiError ? err.message : "Could not save the notes."); } finally { setSaving(false); }
  };
  const footer = !entry ? null : <>
    <button key="delete" type="button" className="btn btn-delete tt-entry-delete" onClick={() => setConfirm(true)}><Icon name="trash" />Delete</button>
    <button key="duplicate" type="button" className="btn" onClick={onDuplicate}><Icon name="copy" />Duplicate</button>
    <button key="edit" type="button" className="btn btn-primary" onClick={onEdit}><Icon name="edit" />Edit</button>
  </>;
  let body = null;
  if (entry) {
    const hue = blockHue(entry, module, look, colourBy);
    const teachingNow = terms.length ? teachingWeek(date, terms) : null;
    const weeks = entry.from && entry.until ? Math.floor((Date.parse(entry.until) - Date.parse(entry.from)) / WEEK_MS) + 1 : null;
    const week = entry.from ? Math.floor((Date.parse(date) - Date.parse(entry.from)) / WEEK_MS) + 1 : null;
    const range = entry.from && entry.until ? `${dayMonth(entry.from, entry.from.slice(0, 4) !== entry.until.slice(0, 4))} to ${dayMonth(entry.until, true)}`
      : entry.from ? `from ${dayMonth(entry.from, true)}` : entry.until ? `until ${dayMonth(entry.until, true)}` : "no end date";
    body = <>
      <div className="tt-entry-chips">
        <span className={`tt-entry-chip is-kind hue-${hue}`}><span className="mod-dot" aria-hidden="true" />{blockLabel(entry, look)}</span>
        {isClass(entry.kind) ? <span className="tt-entry-chip">{categoryLabel.classes}</span> : null}
        <span className="tt-entry-chip"><Icon name="repeat" />{entry.weeks?.length ? `Weeks ${formatWeeks(entry.weeks)}` : "Weekly"}</span>
      </div>
      <ul className="tt-entry-rows">
        <li><Icon name="clock" /><span><strong>{longDate(date)}</strong> · {clockText(entry.start)} – {clockText(entry.end)} <span className="muted">· {lengthOf(clockMinutes(entry.end) - clockMinutes(entry.start))}</span></span></li>
        <li><Icon name="repeat" /><span>Every {WEEKDAYS[entry.weekday - 1]}{entry.weeks?.length ? ` in teaching weeks ${formatWeeks(entry.weeks)}` : ""} <span className="muted">· {range}{week && weeks && week <= weeks ? ` · week ${week} of ${weeks}` : ""}{teachingNow?.week ? ` · teaching week ${teachingNow.week}` : ""}</span></span></li>
        {module ? <li><Icon name="book" /><span><span className={`mod-dot hue-${module.hue}`} aria-hidden="true" /> <strong>{module.code}</strong> · {module.name}</span></li> : null}
        {entry.location ? <li><Icon name="pin" /><span>{entry.location}</span></li> : null}
        <li><Icon name="person" /><span>{entry.owner === "me" ? "Me" : entry.owner}</span></li>
      </ul>
      <section className="tt-entry-notes" aria-labelledby="tt-entry-notes-h">
        <h3 id="tt-entry-notes-h">Notes</h3>
        {draft !== null ? (
          <form className="tt-entry-notes-form" onSubmit={(event) => void saveNotes(event)} aria-label="Notes">
            <textarea className="input textbox" aria-label="Notes" value={draft} maxLength={1000} autoFocus onChange={(event) => setDraft(event.target.value)} />
            <div className="row">
              <button type="button" className="btn btn-sm" onClick={() => { setDraft(null); setError(null); }}>Cancel</button>
              <button type="submit" className="btn btn-sm btn-primary" disabled={saving}>{saving ? "Saving" : "Save notes"}</button>
            </div>
            {error ? <p className="form-error" role="alert">{error}</p> : null}
          </form>
        ) : entry.notes ? <p className="tt-notes">{entry.notes}</p> : <p className="muted">No notes for this {isClass(entry.kind) ? "class" : "block"} yet.</p>}
        {draft === null ? (entry.notes
          ? <button type="button" className="btn btn-sm" onClick={() => setDraft(entry.notes ?? "")}><Icon name="edit" />Edit notes</button>
          : <button type="button" className="btn btn-sm btn-primary" onClick={() => setDraft("")}><Icon name="plus" />Add notes</button>) : null}
      </section>
    </>;
  }
  // The delete asks in its own popup, beside this one rather than in it, so Escape closes only it.
  return <>
    <Modal open={!!entry} onClose={onClose} title={entry?.title ?? ""} className="tt-entry" footer={footer}>{body}</Modal>
    <ConfirmDelete open={!!entry && confirm} title={`Delete ${entry?.title ?? "this block"}?`} action={entry && isClass(entry.kind) ? "Delete class" : "Delete block"}
      onConfirm={() => { setConfirm(false); onDelete(); }} onClose={() => setConfirm(false)}>
      <p><strong>{entry?.title}</strong> is deleted from every week. You can undo it straight after.</p>
    </ConfirmDelete>
  </>;
}
