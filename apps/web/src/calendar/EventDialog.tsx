// The event form (wireframe features, Requirement 4): a modal dialog named "Add event" or
// "Edit event". Saving an edit sends only the fields the user changed, with the revision the
// edit started from and each changed field's value when the form opened (R7-6, R7-7). A stale
// save is refused by the service and the dialog offers both versions. Deleting asks first.
import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router";
import { EventCategory, type EventPatch, type EventView, type Issue, type Project } from "@nexus/schema";
import { ApiError, api, notePathParam } from "../api";
import { baseValuesFor, describeWhen, editFromForm, endNote, eventCategoryLabel, formFor, formZone, noteName, requestFromForm, type EventForm, type FormField } from "./events";
import { clockMinutes, minuteClock } from "./timeBlocks";
import { eventsKey } from "./useEvents";
import { getPreferences } from "../prefs/preferences";
import { ConfirmDelete } from "../components/ConfirmDelete";
import { Icon } from "../components/Icon";
import "./calendar.css";
import { notifyEventAdded, notifyEventChanged, notifyEventDeleted } from "./eventActions";

export interface EventDialogProps {
  /** null for a new event. */
  event: EventView | null;
  /** The day a new event starts on. */
  defaultDate: string;
  defaultStart?: string;
  defaultProject?: string;
  defaultIssue?: Issue;
  timeZone: string;
  /**
   * Called once the dialog has closed, with what happened and the element that opened it. The
   * page puts focus back there, or somewhere sensible when it has gone (after a delete).
   */
  onClose: (result: EventDialogResult, opener: HTMLElement | null) => void;
}

export interface EventDialogResult { saved?: EventView; deleted?: boolean }

const message = (e: unknown) => (e instanceof ApiError || e instanceof Error ? e.message : "Something went wrong.");

export function EventDialog({ event, defaultDate, defaultStart, defaultProject, defaultIssue, timeZone, onClose }: EventDialogProps) {
  const id = useId();
  const client = useQueryClient();
  const dialog = useRef<HTMLDialogElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const titleInput = useRef<HTMLInputElement>(null);
  const confirmNo = useRef<HTMLButtonElement>(null);
  const [form, setForm] = useState<EventForm>(() => formFor(event, { date: defaultDate, start: defaultStart,
    projectId: defaultProject, issueId: defaultIssue?.id, title: defaultIssue?.title, length: getPreferences().calendar.eventLength }));
  const originalForm = useRef(form);
  /** The stored event the form was filled from: what the user changed is measured against it. */
  const [opened, setOpened] = useState<EventView | null>(event);
  /** The stored event this edit is based on; its revision and the changed fields' values go with the save. */
  const [base, setBase] = useState<EventView | null>(event);
  const [fieldError, setFieldError] = useState<{ field: FormField; error: string } | null>(null);
  const [conflict, setConflict] = useState<EventView | null>(null);
  const [gone, setGone] = useState(false);
  const [confirming, setConfirming] = useState<"delete" | "discard" | null>(null);
  const notes = useQuery({ queryKey: ["notes"], queryFn: () => api.get<{ notes: string[] }>("/notes") });
  const projects = useQuery({ queryKey: ["projects"], queryFn: () => api.get<{ projects: Project[] }>("/projects") });
  const issues = useQuery({ queryKey: ["issues", "all"], queryFn: () => api.get<{ issues: Issue[] }>("/issues") });
  const zone = formZone(opened, timeZone);
  const editing = event !== null;
  const series = !!event?.repeatCount;
  const heading = series ? "Edit weekly series" : editing ? "Edit event" : "Add event";

  useEffect(() => {
    const d = dialog.current;
    const active = document.activeElement;
    opener.current = active instanceof HTMLElement && active !== document.body ? active : null;
    if (d && !d.open) d.showModal();
    titleInput.current?.focus();
    return () => { if (d?.open) d.close(); };
  }, []);
  useEffect(() => { if (confirming) confirmNo.current?.focus(); }, [confirming]);

  const close = (result: EventDialogResult = {}) => {
    dialog.current?.close();
    onClose(result, opener.current);
  };
  const cancel = () => {
    if (confirming) {
      setConfirming(null);
      titleInput.current?.focus();
    } else if (JSON.stringify(originalForm.current) === JSON.stringify(form)) close();
    else setConfirming("discard");
  };
  const failed = (e: unknown) => {
    if (e instanceof ApiError && e.code === "REVISION_MISMATCH") {
      const current = (e.details as { current?: EventView } | undefined)?.current;
      if (current) { setConflict(current); setConfirming(null); return; }
    }
    if (e instanceof ApiError && e.code === "NOT_FOUND") { setGone(true); setConfirming(null); }
  };
  const refresh = async () => {
    void client.invalidateQueries({ queryKey: ["upcoming"] });
    await client.invalidateQueries({ queryKey: eventsKey }).catch(() => undefined);
  };
  // The dialog closes once the calendar shows the result, so focus can go to where the event now is.
  const save = useMutation({
    mutationFn: ({ body, from }: { body: object; from: EventView | null }) => (from
      ? api.patch<EventView>(`/events/${encodeURIComponent(from.id)}`, { baseRevision: from.revision, ...body })
      : api.post<EventView>("/events", body)),
    // A corner card says what was done, with Undo (DEC-131).
    onSuccess: async (saved, { body, from }) => {
      await refresh(); close({ saved });
      if (!from) notifyEventAdded(client, saved);
      else {
        const { patch, baseValues } = body as { patch: EventPatch; baseValues: EventPatch };
        notifyEventChanged(client, saved.id, `Updated “${saved.title}”`, patch, baseValues);
      }
    },
    onError: failed,
  });
  const remove = useMutation({
    // What was stored is read first, so Undo can add it again.
    mutationFn: async (from: EventView) => {
      const stored = await api.get<EventView>(`/events/${encodeURIComponent(from.id)}`).catch(() => from);
      await api.del<{ ok: true }>(`/events/${encodeURIComponent(from.id)}?baseRevision=${from.revision}`);
      return stored;
    },
    onSuccess: async (stored) => { await refresh(); close({ deleted: true }); notifyEventDeleted(client, stored); },
    onError: failed,
  });
  const created = opened ? null : requestFromForm(form, zone);
  const edited = opened ? editFromForm(opened, form, zone) : null;
  const result = edited ?? created!;
  // When a timed event ends on a later day, the form says so: its End shows a time only.
  const endsLater = edited?.ok ? endNote(edited.start, edited.end, zone) : created?.ok ? endNote(created.body.start, created.body.end, zone) : "";
  const busy = save.isPending || remove.isPending;

  const submit = (from: EventView | null) => {
    setFieldError(null);
    if (!result.ok) {
      setFieldError({ field: result.field, error: result.error });
      document.getElementById(`${id}-${result.field}`)?.focus();
      return;
    }
    if (edited?.ok && from) {
      if (Object.keys(edited.patch).length === 0) { close(); return; } // nothing changed, so nothing to save
      save.mutate({ from, body: { patch: edited.patch, baseValues: baseValuesFor(from, edited.patch) } });
    } else if (created?.ok) save.mutate({ from: null, body: created.body });
  };
  const onSubmit = (e: FormEvent) => { e.preventDefault(); if (!busy && !gone && !conflict && !confirming) submit(base); };
  const set = <K extends keyof EventForm>(key: K, value: EventForm[K]) => {
    setForm((f) => {
      const next = { ...f, [key]: value };
      // A timed event needs a start time; an all-day event's end is a day, not a time.
      if (key === "allDay") next.end = "";
      return next;
    });
    if (fieldError?.field === key) setFieldError(null);
  };
  const invalid = (field: FormField) => (fieldError?.field === field ? { "aria-invalid": true as const, "aria-errormessage": `${id}-error` } : {});
  const noteOptions = notes.data?.notes ?? [];
  const missingNote = form.notePath && notes.data && !noteOptions.includes(form.notePath);
  const missingProject = form.projectId && !projects.data?.projects.some(({ id }) => id === form.projectId);
  const startMinute = clockMinutes(form.start);
  const missingIssue = form.issueId && !issues.data?.issues.some(({ id }) => id === form.issueId);
  const timesReady = /^([01]\d|2[0-3]):[0-5]\d$/.test(form.start);

  return (<>
    <dialog ref={dialog} className="event-dialog" aria-labelledby={`${id}-h`}
      onCancel={(e) => { e.preventDefault(); if (!busy) cancel(); }}>
      <form className="event-form" onSubmit={onSubmit} noValidate aria-labelledby={`${id}-h`}
        onKeyDown={(event) => {
          if (event.key !== "Enter" || (!event.ctrlKey && !event.metaKey)) return;
          event.preventDefault();
          if (!busy && !gone && !conflict && !confirming) submit(base);
        }}>
        <h2 id={`${id}-h`}>{heading}</h2>
        {editing && opened ? <p className="muted event-was">{describeWhen(opened, timeZone)}</p> : null}
        <div className="event-field">
          <label htmlFor={`${id}-title`}>Title</label>
          <input id={`${id}-title`} ref={titleInput} value={form.title} maxLength={200} required autoComplete="off"
            onChange={(e) => set("title", e.target.value)} {...invalid("title")} />
        </div>
        <div className="event-check">
          <input id={`${id}-allday`} type="checkbox" checked={form.allDay} onChange={(e) => set("allDay", e.target.checked)} />
          <label htmlFor={`${id}-allday`}>All day</label>
        </div>
        <div className="event-row">
          <div className="event-field">
            <label htmlFor={`${id}-date`}>Date</label>
            <input id={`${id}-date`} type="date" value={form.date} required onChange={(e) => set("date", e.target.value)} {...invalid("date")} />
          </div>
          {form.allDay ? (
            <div className="event-field">
              <label htmlFor={`${id}-end`}>End</label>
              <input id={`${id}-end`} type="date" value={form.end} min={form.date || undefined} aria-describedby={`${id}-end-hint`}
                onChange={(e) => set("end", e.target.value)} {...invalid("end")} />
              <p className="muted event-hint" id={`${id}-end-hint`}>The last day, if the event runs over several days.</p>
            </div>
          ) : (
            <>
              <div className="event-field">
                <label htmlFor={`${id}-start`}>Start</label>
                <input id={`${id}-start`} type="time" value={form.start} required aria-describedby={`${id}-zone`}
                  onChange={(e) => set("start", e.target.value)} {...invalid("start")} />
              </div>
              <div className="event-field">
                <label htmlFor={`${id}-end`}>End</label>
                <input id={`${id}-end`} type="time" value={form.end} aria-describedby={`${id}-zone`}
                  onChange={(e) => set("end", e.target.value)} {...invalid("end")} />
              </div>
            </>
          )}
        </div>
        {!form.allDay ? (
          <>
            <div className="row event-duration" role="group" aria-label="Event duration">
              {[[30, "30 min"], [45, "45 min"], [60, "1 hour"], [90, "1½ hours"], [120, "2 hours"]].map(([minutes, label]) => {
                const end = timesReady ? minuteClock((startMinute + Number(minutes)) % 1440) : "";
                return <button key={minutes} type="button" className="btn" disabled={!end} onClick={() => set("end", end)}>{label}</button>;
              })}
            </div>
            <p className="muted event-hint" id={`${id}-zone`}>
              Times are in {zone}{zone !== timeZone ? `, this event's own zone. The calendar shows it in ${timeZone}` : ""}.
              {endsLater}
            </p>
          </>
        ) : null}
        {result.ok ? result.notices.map((n) => <p key={n} className="notice event-hint" role="status">{n}</p>) : null}
        <div className="event-row">
          <div className="event-field">
            <label htmlFor={`${id}-repeat`}>Repeat</label>
            <select id={`${id}-repeat`} value={form.repeatCount === undefined ? "once" : "weekly"}
              onChange={(e) => set("repeatCount", e.target.value === "weekly" ? 4 : undefined)}>
              <option value="once">Does not repeat</option>
              <option value="weekly">Every week</option>
            </select>
          </div>
          {form.repeatCount !== undefined ? <div className="event-field">
            <label htmlFor={`${id}-repeatCount`}>Occurrences</label>
            <input id={`${id}-repeatCount`} type="number" min={2} max={52} step={1} value={form.repeatCount || ""}
              onChange={(e) => set("repeatCount", e.target.valueAsNumber || 0)} {...invalid("repeatCount")} />
          </div> : null}
        </div>
        {series ? <p className="muted event-hint">Changes apply to all occurrences in this series.</p> : null}
        <div className="event-row">
          <div className="event-field">
            <label htmlFor={`${id}-category`}>Category</label>
            <select id={`${id}-category`} value={form.category ?? ""} onChange={(e) => set("category", EventCategory.safeParse(e.target.value).data)}>
              <option value="">No category</option>
              {EventCategory.options.map((category) => <option key={category} value={category}>{eventCategoryLabel[category]}</option>)}
            </select>
          </div>
          <div className="event-field">
            <label htmlFor={`${id}-project`}>Project</label>
            <select id={`${id}-project`} value={form.projectId ?? ""} onChange={(e) => set("projectId", e.target.value || undefined)}>
              <option value="">No project</option>
              {missingProject ? <option value={form.projectId}>{projects.isPending ? "Loading project…" : "Project unavailable"}</option> : null}
              {projects.data?.projects.map((project) => <option key={project.id} value={project.id}>{project.key} · {project.name}</option>)}
            </select>
          </div>
        </div>
        <div className="event-field">
          <label htmlFor={`${id}-issue`}>Linked issue</label>
          <select id={`${id}-issue`} value={form.issueId ?? ""} onChange={(e) => set("issueId", e.target.value || undefined)}>
            <option value="">No linked issue</option>
            {missingIssue ? <option value={form.issueId}>{issues.isPending ? "Loading issue…" : "Issue unavailable"}</option> : null}
            {issues.data?.issues.map((issue) => <option key={issue.id} value={issue.id}>{issue.key} · {issue.title}</option>)}
          </select>
        </div>
        <div className="event-field">
          <label htmlFor={`${id}-location`}>Location</label>
          <input id={`${id}-location`} value={form.location ?? ""} maxLength={200} onChange={(e) => set("location", e.target.value)} />
        </div>
        <div className="event-field">
          <label htmlFor={`${id}-description`}>Description</label>
          <textarea id={`${id}-description`} className="textbox" value={form.description ?? ""} maxLength={4000} onChange={(e) => set("description", e.target.value)} />
        </div>
        <div className="event-field">
          <label htmlFor={`${id}-note`}>Linked note</label>
          <select id={`${id}-note`} value={form.notePath} onChange={(e) => set("notePath", e.target.value)}>
            <option value="">No linked note</option>
            {missingNote ? <option value={form.notePath}>{form.notePath} (not found)</option> : null}
            {noteOptions.map((p) => <option key={p} value={p}>{p}</option>)}
          </select>
          {form.notePath && !missingNote ? <Link className="event-note-link" to={notePathParam(form.notePath)}>Open {noteName(form.notePath)}</Link> : null}
        </div>
        <div className="event-check">
          <input id={`${id}-remind`} type="checkbox" checked={form.reminder} aria-describedby={`${id}-remind-hint`} onChange={(e) => set("reminder", e.target.checked)} />
          <label htmlFor={`${id}-remind`}>Remind me</label>
          <p className="muted event-hint" id={`${id}-remind-hint`}>Nexus reminds you at the time set in <Link to="/settings#reminders">reminder settings</Link>.</p>
        </div>

        {fieldError ? <p className="error" role="alert" id={`${id}-error`}>{fieldError.error}</p> : null}
        {gone ? <p className="error" role="alert">This event no longer exists. Nothing was saved.</p> : null}
        {conflict ? (
          <div className="conflict" role="alert">
            <p>
              Someone else changed this event since you opened it. Theirs: {conflict.title}, {describeWhen(conflict, timeZone)}{conflict.reminder === false ? ", with no reminder" : ""}.
              {" "}Yours is not saved. Keep mine saves the changes you made here over theirs.
            </p>
            <div className="row">
              <button type="button" className="btn" onClick={() => {
                originalForm.current = formFor(conflict, { date: defaultDate });
                setForm(originalForm.current);
                setOpened(conflict);
                setBase(conflict);
                setConflict(null);
              }}>Use theirs</button>
              <button type="button" className="btn" onClick={() => { setBase(conflict); setConflict(null); submit(conflict); }}>Keep mine</button>
            </div>
          </div>
        ) : null}
        {save.error && !(save.error instanceof ApiError && ["REVISION_MISMATCH", "NOT_FOUND"].includes(save.error.code)) ? <p className="error" role="alert">{message(save.error)}</p> : null}

        {confirming === "discard" ? (
          <div className="event-confirm" role="group" aria-labelledby={`${id}-discard`}>
            <p id={`${id}-discard`}>Discard unsaved event changes?</p>
            <div className="row">
              <button type="button" className="btn danger" onClick={() => close()}>Discard changes</button>
              <button type="button" className="btn" ref={confirmNo} onClick={cancel}>Keep editing</button>
            </div>
          </div>
        ) : null}
        <div className="row event-actions">
          <button type="submit" className="btn btn-primary" aria-keyshortcuts="Control+Enter Meta+Enter" disabled={busy || gone || conflict !== null || confirming !== null}>{editing ? "Save event" : "Add event"}</button>
          <button type="button" className="btn" onClick={cancel} disabled={busy || confirming !== null}>Cancel</button>
          {editing ? <button type="button" className="btn btn-delete" disabled={busy || gone || confirming !== null} onClick={() => { remove.reset(); setConfirming("delete"); }}><Icon name="trash" />{series ? "Delete series" : "Delete event"}</button> : null}
        </div>
      </form>
    </dialog>
    {/* The delete asks in its own popup, beside this dialog rather than in it (DEC-138). */}
    <ConfirmDelete open={confirming === "delete" && !!base} title={`Delete ${base?.title ?? "the event"}?`} action={series ? "Delete series" : "Delete event"} busy={busy}
      error={remove.error && !(remove.error instanceof ApiError && ["REVISION_MISMATCH", "NOT_FOUND"].includes(remove.error.code)) ? remove.error : null}
      onConfirm={() => { if (base) remove.mutate(base); }} onClose={() => setConfirming(null)}>
      <p>{series ? "Every occurrence of the series is deleted." : "The event is deleted from the calendar."} You can undo it straight after.</p>
    </ConfirmDelete>
  </>);
}
