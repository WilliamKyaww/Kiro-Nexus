// The profile's preferences for dates, times and the planning pages (DEC-143), shared by every page
// as the appearance is: read once when the app starts, changed from Settings, and kept in step
// with other windows through the service's `preferences.changed` event.
import { useSyncExternalStore } from "react";
import { DEFAULT_PREFERENCES, mergePreferences, type Preferences, type PreferencesPatch, type WeekStart } from "@nexus/schema";
import { addDays, weekdayOf } from "@nexus/schema";
import { api } from "../api";

let current: Preferences = structuredClone(DEFAULT_PREFERENCES);
const listeners = new Set<() => void>();
const emit = () => { for (const listener of listeners) listener(); };
const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };

/** Reads the stored preferences; the defaults stay when the service cannot say. */
export async function loadPreferences(): Promise<void> {
  try { current = (await api.get<{ preferences: Preferences }>("/preferences")).preferences; emit(); } catch { /* the defaults */ }
}

/** Another window (or this one) saved them. */
export function receivePreferences(next: Preferences): void { current = next; emit(); }

/** Saves what changed, showing it at once and putting it back if the save fails. */
export async function savePreferences(patch: PreferencesPatch): Promise<Preferences> {
  const before = current;
  current = mergePreferences(current, patch) as Preferences;
  emit();
  try {
    current = (await api.patch<{ preferences: Preferences }>("/preferences", patch)).preferences;
    emit();
    return current;
  } catch (error) {
    current = before;
    emit();
    throw error;
  }
}

export const getPreferences = (): Preferences => current;
export const usePreferences = (): Preferences => useSyncExternalStore(subscribe, getPreferences);

const pad = (n: number) => String(n).padStart(2, "0");

/**
 * A time of day as Settings' clock says: "14:30", or "2:30pm" with the 12-hour clock ("2pm" on the
 * hour). Takes "HH:MM" or minutes from midnight.
 */
export function clockText(time: string | number, clock = current.clock): string {
  const minutes = typeof time === "number" ? time : Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
  const h = Math.floor(minutes / 60) % 24, m = minutes % 60;
  if (clock === "24h") return `${pad(h)}:${pad(m)}`;
  const suffix = h < 12 ? "am" : "pm";
  const h12 = ((h + 11) % 12) + 1;
  return m ? `${h12}:${pad(m)}${suffix}` : `${h12}${suffix}`;
}

/** For Intl formats that show a time: the cycle Settings' clock asks for. */
export const hourCycle = (clock = current.clock): "h23" | "h12" => (clock === "12h" ? "h12" : "h23");

/** The seven dates of the week that holds `date`, starting on the first day Settings names. */
export function weekDates(date: string, start: WeekStart = current.weekStart): string[] {
  const first = start === "monday" ? 1 : start === "sunday" ? 7 : 6;
  const back = (weekdayOf(date) - first + 7) % 7;
  const begin = addDays(date, -back);
  return Array.from({ length: 7 }, (_, i) => addDays(begin, i));
}
