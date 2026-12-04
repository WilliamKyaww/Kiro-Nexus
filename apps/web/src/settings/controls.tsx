// The parts every Settings page shares (DEC-143): a row with a title, a line of help and its
// control at the right, as Temporal's Settings lay them out, and the segmented switch.
import type { ReactNode } from "react";
import type { PreferencesPatch } from "@nexus/schema";
import { ApiError } from "../api";
import { notify } from "../shell/actionCards";
import { savePreferences } from "../prefs/preferences";

/** One setting: what it is and what it does on the left, its control on the right. */
export function SettingRow({ title, hint, children, id }: { title: string; hint?: ReactNode; children: ReactNode; id?: string }) {
  return (
    <div className="set-pref" id={id}>
      <div className="set-pref-text">
        <p className="set-pref-title">{title}</p>
        {hint ? <p className="set-pref-hint">{hint}</p> : null}
      </div>
      <div className="set-pref-control">{children}</div>
    </div>
  );
}

/** A card of rows. */
export function SettingRows({ label, children }: { label: string; children: ReactNode }) {
  return <div className="set-prefs" role="group" aria-label={label}>{children}</div>;
}

/** A switch between a few choices; the pressed one is the current value. */
export function Segmented<T extends string>({ label, value, options, onChange }: {
  label: string; value: T; options: Array<{ value: T; label: string; icon?: ReactNode }>; onChange: (next: T) => void;
}) {
  return (
    <div className="segmented" role="group" aria-label={label}>
      {options.map((o) => (
        <button key={o.value} type="button" aria-pressed={o.value === value} onClick={() => { if (o.value !== value) onChange(o.value); }}>{o.icon}{o.label}</button>
      ))}
    </div>
  );
}

/** Saves a change straight away. A failed save puts the old value back and says why, in a card. */
export function savePreference(patch: PreferencesPatch): void {
  savePreferences(patch).catch((e) => notify(`Could not save that setting: ${e instanceof ApiError ? e.message : "the service did not answer."}`, { tone: "error" }));
}

export const HOURS = Array.from({ length: 25 }, (_, h) => h);
export const lengthLabel = (minutes: number) => {
  if (minutes === 0) return "No end";
  const h = Math.floor(minutes / 60), m = minutes % 60;
  if (!h) return `${m} minutes`;
  if (m === 30) return h === 1 ? "1½ hours" : `${h}½ hours`;
  return m ? `${h} h ${m} min` : h === 1 ? "1 hour" : `${h} hours`;
};
