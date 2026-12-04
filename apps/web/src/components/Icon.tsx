// The shared icon set (UI port, phase 1): the wireframe's sprite symbols, drawn as inline SVG on
// a 24 px grid with a 1.75 stroke and round caps and joins, shown at 16 px (DESIGN.md, "Shapes").
// An icon is decorative unless it is given a label: then it is an image with that name.
// StatusIcon draws the status rings and PriorityIcon the priority bars and the urgent square.
// Colours come from the stylesheet's tokens (the .i, .st and .prio rules in styles.css).
import type { ReactNode } from "react";
import type { IssuePriority, IssueStatus } from "@nexus/schema";
import { priorityLabel, statusLabel } from "../format";

const PATHS = {
  menu: <path d="M4 7h16M4 12h16M4 17h16" />,
  search: <><circle cx="11" cy="11" r="6.5" /><path d="m20 20-4.2-4.2" /></>,
  plus: <path d="M12 5v14M5 12h14" />,
  // Run now: an agent's workspace check (Will, 3 December).
  play: <path d="M8 5.5v13l10.5-6.5z" />,
  // Add folder: every add action carries the plus (DEC-066, DEC-118).
  "folder-plus": <path d="M3.5 7.5a1 1 0 0 1 1-1h4.6l2 2h8.4a1 1 0 0 1 1 1V18a1 1 0 0 1-1 1h-15a1 1 0 0 1-1-1zM12 11v5M9.5 13.5h5" />,
  minus: <path d="M5 12h14" />,
  // The skills hub (DEC-110): a repository's stars, and a page that opens outside the app.
  star: <path d="m12 4.5 2.3 4.7 5.2.8-3.75 3.65.9 5.15L12 16.35 7.35 18.8l.9-5.15L4.5 10l5.2-.8z" />,
  external: <path d="M14 4.5h5.5V10M19.5 4.5 11 13M17 13.5v5a1 1 0 0 1-1 1H5.5a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1h5" />,
  fit: <path d="M9 4H4v5m11-5h5v5M4 15v5h5m11-5v5h-5" />,
  target: <><circle cx="12" cy="12" r="6" /><path d="M12 3v3m0 12v3M3 12h3m12 0h3" /></>,
  paperclip: <path d="m9 14 6-6a2 2 0 0 1 3 3l-8 8a4 4 0 0 1-6-6l9-9a5 5 0 0 1 7 7l-8 8" />,
  archive: <><rect x="3.5" y="4.5" width="17" height="4" rx="1" /><path d="M5 8.5v10a1.5 1.5 0 0 0 1.5 1.5h11a1.5 1.5 0 0 0 1.5-1.5v-10M10 12.5h4" /></>,
  trash: <path d="M4 6h16m-10 0V4h4v2M6 6l1 14h10l1-14m-8 4v6m4-6v6" />,
  sort: <path d="M8 19V5m-3 3 3-3 3 3m5-3v14m-3-3 3 3 3-3" />,
  expand: <path d="m8 9 4-4 4 4m-8 6 4 4 4-4" />,
  collapse: <path d="m8 5 4 4 4-4m-8 14 4-4 4 4" />,
  split: <><rect x="4" y="5" width="16" height="14" rx="2" /><path d="M12 5v14" /></>,
  eye: <><path d="M3 12s3-6 9-6 9 6 9 6-3 6-9 6-9-6-9-6z" /><circle cx="12" cy="12" r="2.5" /></>,
  copy: <><rect x="8" y="8" width="12" height="12" rx="2" /><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2" /></>,
  bookmark: <path d="M7 4h10v16l-5-4-5 4z" />,
  home: <path d="M4 10.5 12 4l8 6.5V19a1 1 0 0 1-1 1h-4.5v-5.5h-5V20H5a1 1 0 0 1-1-1z" />,
  note: <path d="M7 3.5h7l4.5 4.5V20a.5.5 0 0 1-.5.5H7a.5.5 0 0 1-.5-.5V4a.5.5 0 0 1 .5-.5zM13.5 3.5v5h5M9.5 12.5h5M9.5 16h4" />,
  graph: <><circle cx="6" cy="6" r="2.2" /><circle cx="18" cy="8" r="2.2" /><circle cx="9" cy="18" r="2.2" /><circle cx="18" cy="18" r="2.2" /><path d="M8.2 6.4l7.6 1.2M6.5 8.1l1.9 7.8M18 10.2v5.6M11.2 18h4.6" /></>,
  board: <><rect x="3.5" y="4.5" width="17" height="15" rx="2" /><path d="M9.5 4.5v15M15 4.5v15" /></>,
  calendar: <><rect x="3.5" y="5" width="17" height="15.5" rx="2" /><path d="M3.5 10h17M8 3v4M16 3v4" /></>,
  bell: <path d="M6.5 16.5V11a5.5 5.5 0 0 1 11 0v5.5l1.5 2h-14zM10 20.5a2 2 0 0 0 4 0" />,
  settings: <><path strokeLinejoin="round" d="M9.69 5.29 10.23 2.87h3.54l.54 2.42.8.33 2.09-1.33 2.51 2.51-1.33 2.09.33.8 2.42.54v3.54l-2.42.54-.33.8 1.33 2.09-2.51 2.51-2.09-1.33-.8.33-.54 2.42h-3.54l-.54-2.42-.8-.33-2.09 1.33-2.51-2.51 1.33-2.09-.33-.8-2.42-.54v-3.54l2.42-.54.33-.8-1.33-2.09 2.51-2.51 2.09 1.33z" /><circle cx="12" cy="12" r="3" /></>,
  filters: <><path d="M4 7h9M17 7h3M4 17h3M11 17h9" /><circle cx="15" cy="7" r="2" /><circle cx="9" cy="17" r="2" /></>,
  pilcrow: <path d="M11 20V4h7M15 4v16M11 4a4 4 0 0 0 0 8" />,
  keyboard: <><rect x="3" y="6.5" width="18" height="11" rx="2" /><path d="M7 10h.01M10.5 10h.01M14 10h.01M17.5 10h.01M8 14h8" /></>,
  "chevron-down": <path d="m7 10 5 5 5-5" />,
  "chevron-right": <path d="m10 7 5 5-5 5" />,
  "chevron-left": <path d="m14 7-5 5 5 5" />,
  folder: <path d="M3.5 7.5a1 1 0 0 1 1-1h4.6l2 2h8.4a1 1 0 0 1 1 1V18a1 1 0 0 1-1 1h-15a1 1 0 0 1-1-1z" />,
  message: <path d="M5 5.5h14a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1h-8.5L6 20v-3.5H5a1 1 0 0 1-1-1v-9a1 1 0 0 1 1-1z" />,
  link: <path d="M10.5 13.5a3.5 3.5 0 0 0 5 0l3-3a3.5 3.5 0 0 0-5-5l-1 1M13.5 10.5a3.5 3.5 0 0 0-5 0l-3 3a3.5 3.5 0 0 0 5 5l1-1" />,
  check: <path d="m5 12.5 4.5 4.5L19 7.5" />,
  edit: <path d="m14.5 6.5 3 3M5 19l4.5-1 10-10a2.1 2.1 0 0 0-3-3l-10 10z" />,
  sun: <><circle cx="12" cy="12" r="4" /><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4" /></>,
  moon: <path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z" />,
  x: <path d="M6 6l12 12M18 6 6 18" />,
  clock: <><circle cx="12" cy="12" r="8" /><path d="M12 8v4.5l3 1.5" /></>,
  send: <path d="M12 19V5M6 11l6-6 6 6" />,
  // The app's own mark for a section that needs a workspace first.
  lock: <><rect x="5" y="11" width="14" height="9" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></>,
  // A person: who made a change on an issue's activity timeline.
  person: <><circle cx="12" cy="8.5" r="3.5" /><path d="M5.5 19.5a6.5 6.5 0 0 1 13 0" /></>,
  // Keys, chat and the redesigned shell (nexus-refresh).
  key: <><circle cx="8" cy="15" r="3.5" /><path d="m10.5 12.5 8-8M15.5 7.5l2 2M17.5 5.5l2 2" /></>,
  refresh: <path d="M19 12a7 7 0 1 1-2.05-4.95M19 4.5v4h-4" />,
  flag: <path d="M6 20.5V4.5m0 0h10l-2 3.5 2 3.5H6" />,
  filter: <path d="M4 6h16M7 12h10M10 18h4" />,
  download: <path d="M12 4v11m-4.5-4.5L12 15l4.5-4.5M5 19.5h14" />,
  upload: <path d="M12 15V4m-4.5 4.5L12 4l4.5 4.5M5 19.5h14" />,
  more: <><circle cx="6" cy="12" r="1.2" /><circle cx="12" cy="12" r="1.2" /><circle cx="18" cy="12" r="1.2" /></>,
  grip: <><circle cx="9" cy="7" r="1" /><circle cx="15" cy="7" r="1" /><circle cx="9" cy="12" r="1" /><circle cx="15" cy="12" r="1" /><circle cx="9" cy="17" r="1" /><circle cx="15" cy="17" r="1" /></>,
  "eye-off": <><path d="M4 4l16 16M10.6 6.2A9 9 0 0 1 12 6c6 0 9 6 9 6a15 15 0 0 1-2.6 3.4M6.5 7.6C4.2 9.2 3 12 3 12s3 6 9 6a8.6 8.6 0 0 0 3.6-.8" /><path d="M10 10.2a2.5 2.5 0 0 0 3.8 3.3" /></>,
  sparkle: <path d="M12 3.5 13.8 9l5.7 1.8-5.7 1.9L12 18.5l-1.8-5.8-5.7-1.9L10.2 9zM18.5 3.5v3M17 5h3" />,
  panel: <><rect x="3.5" y="4.5" width="17" height="15" rx="2" /><path d="M14.5 4.5v15" /></>,
  "panel-left": <><rect x="3.5" y="4.5" width="17" height="15" rx="2" /><path d="M9.5 4.5v15" /></>,
  bolt: <path d="M13 3 5 13.5h6L10 21l8-10.5h-6z" />,
  shield: <path d="M12 3.5 19 6v5.5c0 4.5-3 7.8-7 9-4-1.2-7-4.5-7-9V6z" />,
  list: <path d="M9 6.5h11M9 12h11M9 17.5h11M4.5 6.5h.01M4.5 12h.01M4.5 17.5h.01" />,
  timetable: <><rect x="3.5" y="5" width="17" height="15.5" rx="2" /><path d="M3.5 10h17M8 3v4M16 3v4M8.5 13.5h3v3h-3z" /></>,
  stop: <rect x="6.5" y="6.5" width="11" height="11" rx="2" />,
  chat: <path d="M4.5 6.5a2 2 0 0 1 2-2h11a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H10l-4.5 3.5V16.5h0a1 1 0 0 1-1-1z" />,
  // The editor's right-click menu, an icon on every item as Manuscript's (Will, 3 December).
  scissors: <><circle cx="6.5" cy="17" r="2.5" /><circle cx="17.5" cy="17" r="2.5" /><path d="M8.3 15.2 18 4.5M15.7 15.2 6 4.5" /></>,
  clipboard: <><rect x="5.5" y="5" width="13" height="15.5" rx="2" /><path d="M9 5V3.5h6V5M9 11h6M9 15h4" /></>,
  type: <path d="M5.5 7V5h13v2M12 5v14M9.5 19h5" />,
  "select-all": <path d="M5 8.5V5h3.5M15.5 5H19v3.5M19 15.5V19h-3.5M8.5 19H5v-3.5M11 5h2M11 19h2M5 11v2M19 11v2" />,
  bold: <path d="M7.5 5h5.5a3.5 3.5 0 0 1 0 7H7.5zm0 7h6.5a3.5 3.5 0 0 1 0 7H7.5z" />,
  heading: <path d="M6.5 5v14M17.5 5v14M6.5 12h11" />,
  // The editor's Format, Paragraph and Insert items (DEC-132).
  italic: <path d="M10 5h8M6 19h8M14.5 5 9.5 19" />,
  strike: <path d="M5 12h14M16.5 7.5C16 6 14.4 5 12.3 5 9.6 5 8 6.4 8 8.2c0 1.3.8 2.3 2.4 2.9M8 16.5c.6 1.6 2.2 2.5 4.4 2.5 2.7 0 4.3-1.4 4.3-3.3 0-.8-.3-1.5-.9-2" />,
  code: <path d="m8.5 8-4 4 4 4M15.5 8l4 4-4 4" />,
  "code-block": <><rect x="3.5" y="4.5" width="17" height="15" rx="2.5" /><path d="m10 10-2.5 2.5L10 15M14 10l2.5 2.5L14 15" /></>,
  quote: <path d="M5.5 5v14M10 7.5h9M10 12h9M10 16.5h6" />,
  "list-ordered": <path d="M10 6.5h10M10 12h10M10 17.5h10M4 5.5l1.5-1v4.5M4 9h3M4 13.5c0-.8.7-1.5 1.5-1.5S7 12.6 7 13.4c0 1.1-3 1.9-3 3.6h3" />,
  "list-task": <path d="m4 6.5 1.5 1.5L8 5.5M4 16.5l1.5 1.5 2.5-2.5M11 7h9M11 17h9" />,
  insert: <><rect x="4" y="4" width="16" height="16" rx="3" /><path d="M12 8.5v7M8.5 12h7" /></>,
  extract: <path d="M13.5 3.5H7a.5.5 0 0 0-.5.5v16a.5.5 0 0 0 .5.5h10a.5.5 0 0 0 .5-.5v-6M14 10l6.5-6.5M15.5 3.5h5v5" />,
  // A table: GitHub-flavoured tables in the live preview (DEC-123).
  table: <><rect x="3.5" y="5" width="17" height="14" rx="2" /><path d="M3.5 10h17M3.5 14.5h17M10 10v9" /></>,
  chart: <path d="M4 20h16M7 16.5V12M12 16.5V6M17 16.5V9.5" />,
  poster: <><rect x="5" y="3.5" width="14" height="17" rx="2" /><path d="M8.5 8h7M8.5 11.5h4.5M8.5 16h7" /></>,
  // A timetable block's popup (DEC-124): where it is, how it repeats, and its module.
  pin: <><path d="M12 20.5s-6.5-5.4-6.5-10.5a6.5 6.5 0 0 1 13 0c0 5.1-6.5 10.5-6.5 10.5z" /><circle cx="12" cy="10" r="2.4" /></>,
  repeat: <path d="M16.5 3.5 19 6l-2.5 2.5M5 11.5V10a4 4 0 0 1 4-4h10M7.5 20.5 5 18l2.5-2.5M19 12.5V14a4 4 0 0 1-4 4H5" />,
  book: <path d="M5 18.5V5.5a2 2 0 0 1 2-2h11.5v13H7a2 2 0 0 0-2 2 2 2 0 0 0 2 2h11.5M9 7.5h6" />,
  // The corner cards for actions (Will, 4 December, DEC-131): done, undone or failed, and Undo and Redo.
  "check-circle": <><circle cx="12" cy="12" r="8.5" /><path d="m8.5 12.2 2.4 2.4 4.8-4.9" /></>,
  info: <><circle cx="12" cy="12" r="8.5" /><path d="M12 11v5.5M12 7.6v.4" /></>,
  alert: <><circle cx="12" cy="12" r="8.5" /><path d="M12 7.5v5.5M12 16.2v.4" /></>,
  undo: <path d="M9 14 4.5 9.5 9 5M4.5 9.5H14a5.5 5.5 0 0 1 0 11h-2.5" />,
  redo: <path d="m15 14 4.5-4.5L15 5M19.5 9.5H10a5.5 5.5 0 0 0 0 11h2.5" />,
  // The workspace popover (DEC-130): show the folder, and manage workspaces.
  "folder-open": <path d="M4 18.5V6.5a1 1 0 0 1 1-1h4.5l2 2H18a1 1 0 0 1 1 1v2M4 18.5l2.6-7.2a1 1 0 0 1 .95-.65H20.2a.8.8 0 0 1 .75 1.07L18.6 18a1 1 0 0 1-.95.5z" />,
} satisfies Record<string, ReactNode>;

export type IconName = keyof typeof PATHS;

/** A name makes the icon an image for assistive technology; without one it is hidden. */
function a11y(label: string | undefined) {
  return label ? { role: "img", "aria-label": label } : { "aria-hidden": true as const };
}

export function Icon({ name, label, className }: { name: IconName; label?: string; className?: string }) {
  return (
    <svg className={className ? `i ${className}` : "i"} viewBox="0 0 24 24" focusable="false" {...a11y(label)}>
      {PATHS[name]}
    </svg>
  );
}

const STATUS_CLASS: Record<IssueStatus, string> = { todo: "st-todo", in_progress: "st-progress", done: "st-done" };

/**
 * The status ring: empty for To do, half filled for In progress, filled with a check for Done.
 * It is named by default ("To do", "In progress", "Done"), because a ring often carries the
 * status alone; pass `decorative` when the status is also written beside it.
 */
export function StatusIcon({ status, label, decorative, className }: { status: IssueStatus; label?: string; decorative?: boolean; className?: string }) {
  const name = decorative ? undefined : label ?? statusLabel[status];
  return (
    <svg className={`st ${STATUS_CLASS[status]}${className ? ` ${className}` : ""}`} viewBox="0 0 24 24" focusable="false" {...a11y(name)}>
      {status === "done" ? (
        <><circle cx="12" cy="12" r="8" className="st-fill" /><path d="m8.6 12.2 2.3 2.3 4.5-4.7" className="st-mark" /></>
      ) : (
        <>
          <circle cx="12" cy="12" r="7" className="st-ring" />
          {status === "in_progress" ? <path d="M12 8.5a3.5 3.5 0 0 1 0 7z" className="st-fill" /> : null}
        </>
      )}
    </svg>
  );
}

/**
 * Priority: three bars rising 5, 8 and 12 px, filled from the left (one for Low, two for Medium,
 * three for High), and a filled square with an exclamation mark for Urgent. Named by default
 * ("Low priority" and so on); pass `decorative` when the priority is also written beside it.
 */
export function PriorityIcon({ priority, label, decorative, className }: { priority: IssuePriority; label?: string; decorative?: boolean; className?: string }) {
  const name = decorative ? undefined : label ?? `${priorityLabel[priority]} priority`;
  if (priority === "urgent") {
    return (
      <svg className={`prio-urgent${className ? ` ${className}` : ""}`} viewBox="0 0 16 16" focusable="false" {...a11y(name)}>
        <rect x="1" y="1" width="14" height="14" rx="3.5" className="prio-urgent-box" />
        <path d="M8 4.3v4.4M8 11.4v.4" className="prio-urgent-mark" />
      </svg>
    );
  }
  return (
    <span className={`prio prio-${priority}${className ? ` ${className}` : ""}`} {...(name ? { role: "img", "aria-label": name } : { "aria-hidden": true as const })}>
      <i /><i /><i />
    </span>
  );
}
