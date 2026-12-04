// Settings' Date and time, and the Project management group's Projects and Calendar (Will,
// 4 December 2026, DEC-143), after Temporal's Settings. They belong to this computer's profile,
// so every workspace shows the same week, clock and defaults. Each change is saved at once.
import { useQuery } from "@tanstack/react-query";
import { CALENDAR_VIEWS, TIME_INTERVALS, type WorkspaceView } from "@nexus/schema";
import { api } from "../api";
import { Icon } from "../components/Icon";
import { priorityLabel } from "../format";
import { clockText, usePreferences } from "../prefs/preferences";
import { HOURS, Segmented, SettingRow, SettingRows, lengthLabel, savePreference } from "./controls";

const VIEW_LABEL: Record<(typeof CALENDAR_VIEWS)[number], string> = { month: "Month", week: "Week", day: "Day", agenda: "Agenda" };
const PRIORITIES = ["low", "medium", "high", "urgent"] as const;

/** Two selects for the first and last hour a day view shows. */
export function HourRange({ label, from, to, onChange }: { label: string; from: number; to: number; onChange: (next: { dayStart?: number; dayEnd?: number }) => void }) {
  const clock = usePreferences().clock;
  return (
    <div className="set-hours" role="group" aria-label={label}>
      <select className="input" aria-label={`${label}: from`} value={from} onChange={(e) => onChange({ dayStart: Number(e.target.value) })}>
        {HOURS.slice(0, 24).filter((h) => h < to).map((h) => <option key={h} value={h}>{clockText(h * 60, clock)}</option>)}
      </select>
      <span className="muted">to</span>
      <select className="input" aria-label={`${label}: to`} value={to} onChange={(e) => onChange({ dayEnd: Number(e.target.value) })}>
        {HOURS.slice(1).filter((h) => h > from).map((h) => <option key={h} value={h}>{h === 24 ? (clock === "24h" ? "24:00" : "Midnight") : clockText(h * 60, clock)}</option>)}
      </select>
    </div>
  );
}

export function IntervalSelect({ label, value, onChange }: { label: string; value: number; onChange: (n: (typeof TIME_INTERVALS)[number]) => void }) {
  return (
    <select className="input" aria-label={label} value={value} onChange={(e) => onChange(Number(e.target.value) as (typeof TIME_INTERVALS)[number])}>
      {TIME_INTERVALS.map((n) => <option key={n} value={n}>{n === 60 ? "1 hour" : `${n} minutes`}</option>)}
    </select>
  );
}

export function LengthSelect({ label, value, options, onChange }: { label: string; value: number; options: number[]; onChange: (n: number) => void }) {
  const all = options.includes(value) ? options : [...options, value].sort((a, b) => a - b);
  return (
    <select className="input" aria-label={label} value={value} onChange={(e) => onChange(Number(e.target.value))}>
      {all.map((n) => <option key={n} value={n}>{lengthLabel(n)}</option>)}
    </select>
  );
}

export function DateTimeSettings() {
  const prefs = usePreferences();
  const workspace = useQuery({ queryKey: ["workspace"], queryFn: () => api.get<WorkspaceView>("/workspace") });
  const zone = workspace.data?.workspace?.timeZone;
  return (
    <section className="set-group" aria-labelledby="settings-datetime-h" id="settings-datetime">
      <h2 id="settings-datetime-h">Date and time</h2>
      <p className="set-intro">For every page: Home, the calendar, the timetable and the scheduled jobs. These belong to this computer, so every workspace uses them, and they are saved as you change them.</p>
      <SettingRows label="Date and time">
        <SettingRow title="First day of the week" hint="Where the calendar, the timetable and Home start a week.">
          <select className="input" aria-label="First day of the week" value={prefs.weekStart} onChange={(e) => savePreference({ weekStart: e.target.value as typeof prefs.weekStart })}>
            <option value="monday">Monday</option><option value="sunday">Sunday</option><option value="saturday">Saturday</option>
          </select>
        </SettingRow>
        <SettingRow title="Clock" hint="How times show on the timetable, the calendar and Home. Times you type follow your computer's own setting.">
          <Segmented label="Clock" value={prefs.clock} onChange={(clock) => savePreference({ clock })}
            options={[{ value: "24h", label: "24-hour (14:00)" }, { value: "12h", label: "12-hour (2pm)" }]} />
        </SettingRow>
      </SettingRows>
      {zone ? <p className="set-foot muted">Dates and times are in this workspace's time zone, {zone}.</p> : null}
    </section>
  );
}

export function ProjectsSettings() {
  const prefs = usePreferences().projects;
  return (
    <section className="set-group" aria-labelledby="settings-projects-h" id="settings-projects">
      <h2 id="settings-projects-h">Projects</h2>
      <p className="set-intro">For every board in every workspace. Saved as you change them.</p>
      <SettingRows label="Projects">
        <SettingRow title="Default priority" hint="What Add issue starts with. You can still choose another for each issue.">
          <select className="input" aria-label="Default priority" value={prefs.defaultPriority} onChange={(e) => savePreference({ projects: { defaultPriority: e.target.value as typeof prefs.defaultPriority } })}>
            {PRIORITIES.map((p) => <option key={p} value={p}>{priorityLabel[p]}</option>)}
          </select>
        </SettingRow>
        <SettingRow title="A project opens as" hint="A board of columns, or the Backlog's list. The switch on a project still changes it there.">
          <Segmented label="A project opens as" value={prefs.defaultView} onChange={(defaultView) => savePreference({ projects: { defaultView } })}
            options={[{ value: "board", label: "Board", icon: <Icon name="board" /> }, { value: "backlog", label: "Backlog", icon: <Icon name="list" /> }]} />
        </SettingRow>
      </SettingRows>
    </section>
  );
}

export function CalendarSettings() {
  const prefs = usePreferences().calendar;
  return (
    <section className="set-group" aria-labelledby="settings-calendar-h" id="settings-calendar">
      <h2 id="settings-calendar-h">Calendar</h2>
      <p className="set-intro">For the calendar in every workspace. Saved as you change them. The first day of the week is in Date and time.</p>
      <SettingRows label="Calendar">
        <SettingRow title="Opens on" hint="The view the calendar shows first. In a narrow window it opens on the Agenda.">
          <select className="input" aria-label="Opens on" value={prefs.defaultView} onChange={(e) => savePreference({ calendar: { defaultView: e.target.value as typeof prefs.defaultView } })}>
            {CALENDAR_VIEWS.map((v) => <option key={v} value={v}>{VIEW_LABEL[v]}</option>)}
          </select>
        </SettingRow>
        <SettingRow title="Hours shown" hint="The Week and Day views show these hours, and widen to fit an event outside them. Show full day still shows all 24.">
          <HourRange label="Hours shown" from={prefs.dayStart} to={prefs.dayEnd} onChange={(next) => savePreference({ calendar: next })} />
        </SettingRow>
        <SettingRow title="Time interval" hint="Where an event snaps to when you drag it or its end.">
          <IntervalSelect label="Time interval" value={prefs.interval} onChange={(interval) => savePreference({ calendar: { interval } })} />
        </SettingRow>
        <SettingRow title="Default event length" hint="What Add event gives a timed event. The buttons under its times still change it.">
          <LengthSelect label="Default event length" value={prefs.eventLength} options={[0, 15, 30, 45, 60, 90, 120, 180]} onChange={(eventLength) => savePreference({ calendar: { eventLength } })} />
        </SettingRow>
      </SettingRows>
    </section>
  );
}
