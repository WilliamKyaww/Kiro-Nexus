// The event form (wireframe features, Requirement 4): a modal dialog named "New event" or
// "Edit event". Saving an edit sends only the fields the user changed, with the revision the
// edit started from and each changed field's value when the form opened (R7-6, R7-7). A stale
// save is refused by the service and the dialog offers both versions. Deleting asks first.
import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router";
import type { EventView } from "@nexus/schema";
import { ApiError, api, notePathParam } from "../api";
import { baseValuesFor, describeWhen, editFromForm, endNote, formFor, formZone, noteName, requestFromForm, type EventForm, type FormField } from "./events";
import { eventsKey } from "./useEvents";
import "./calendar.css";

export interface EventDialogProps {
  /** null for a new event. */
  event: EventView | null;
  /** The day a new event starts on. */
  defaultDate: string;
  timeZone: string;
  /**
   * Called once the dialog has closed, with what happened and the element that opened it. The
   * page puts focus back there, or somewhere sensible when it has gone (after a delete).
   */
  onClose: (result: EventDialogResult, opener: HTMLElement | null) => void;
}

export interface EventDialogResult { saved?: EventView; deleted?: boolean }

const message = (e: unknown) => (e instanceof ApiError || e instanceof Error ? e.message : "Something went wrong.");

export function EventDialog({ event, defaultDate, timeZone, onClose }: EventDialogProps) {
  const id = useId();
  const client = useQueryClient();
  const dialog = useRef<HTMLDialogElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const titleInput = useRef<HTMLInputElement>(null);
  const confirmNo = useRef<HTMLButtonElement>(null);
  const [form, setForm] = useState<EventForm>(() => formFor(event, { date: defaultDate }));
  /** The stored event the form was filled from: what the user changed is measured against it. */
  const [opened, setOpened] = useState<EventView | null>(event);
  /** The stored event this edit is based on; its revision and the changed fields' values go with the save. */
  const [base, setBase] = useState<EventView | null>(event);
  const [fieldError, setFieldError] = useState<{ field: FormField; error: string } | null>(null);
  const [conflict, setConflict] = useState<EventView | null>(null);
  const [gone, setGone] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const notes = useQuery({ queryKey: ["notes"], queryFn: () => api.get<{ notes: string[] }>("/notes") });
  const zone = formZone(opened, timeZone);
  const editing = event !== null;
  const heading = editing ? "Edit event" : "New event";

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
  const failed = (e: unknown) => {
    if (e instanceof ApiError && e.code === "REVISION_MISMATCH") {
      const current = (e.details as { current?: EventView } | undefined)?.current;
      if (current) { setConflict(current); setConfirming(false); return; }
    }
    if (e instanceof ApiError && e.code === "NOT_FOUND") { setGone(true); setConfirming(false); }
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
    onSuccess: async (saved) => { await refresh(); close({ saved }); },
    onError: failed,
  });
  const remove = useMutation({
    mutationFn: (from: EventView) => api.del<{ ok: true }>(`/events/${encodeURIComponent(from.id)}?baseRevision=${from.revision}`),
    onSuccess: async () => { await refresh(); close({ deleted: true }); },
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
  const onSubmit = (e: FormEvent) => { e.preventDefault(); if (!busy && !gone && !conflict) submit(base); };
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

  return (
    <dialog ref={dialog} className="event-dialog" aria-labelledby={`${id}-h`}
      onCancel={(e) => { e.preventDefault(); if (!busy) close(); }}>
      <form className="event-form" onSubmit={onSubmit} noValidate aria-labelledby={`${id}-h`}>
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
          <p className="muted event-hint" id={`${id}-zone`}>
            Times are in {zone}{zone !== timeZone ? `, this event's own zone. The calendar shows it in ${timeZone}` : ""}.
            {endsLater}
          </p>
        ) : null}
        {result.ok ? result.notices.map((n) => <p key={n} className="notice event-hint" role="status">{n}</p>) : null}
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
              <button type="button" className="btn" onClick={() => { setForm(formFor(conflict, { date: defaultDate })); setOpened(conflict); setBase(conflict); setConflict(null); }}>Use theirs</button>
              <button type="button" className="btn" onClick={() => { setBase(conflict); setConflict(null); submit(conflict); }}>Keep mine</button>
            </div>
          </div>
        ) : null}
        {save.error && !(save.error instanceof ApiError && ["REVISION_MISMATCH", "NOT_FOUND"].includes(save.error.code)) ? <p className="error" role="alert">{message(save.error)}</p> : null}
        {remove.error && !(remove.error instanceof ApiError && ["REVISION_MISMATCH", "NOT_FOUND"].includes(remove.error.code)) ? <p className="error" role="alert">{message(remove.error)}</p> : null}

        {confirming && base ? (
          <div className="event-confirm" role="group" aria-labelledby={`${id}-confirm`}>
            <p id={`${id}-confirm`}>Delete “{base.title}”? This cannot be undone.</p>
            <div className="row">
              <button type="button" className="btn danger" disabled={busy} onClick={() => remove.mutate(base)}>Yes, delete event</button>
              <button type="button" className="btn" ref={confirmNo} onClick={() => setConfirming(false)}>Don&apos;t delete</button>
            </div>
          </div>
        ) : null}
        <div className="row event-actions">
          <button type="submit" className="btn btn-primary" disabled={busy || gone || conflict !== null}>Save event</button>
          <button type="button" className="btn" onClick={() => close()} disabled={busy}>Cancel</button>
          {editing ? <button type="button" className="btn danger" disabled={busy || gone || confirming} onClick={() => setConfirming(true)}>Delete event</button> : null}
        </div>
      </form>
    </dialog>
  );
}
