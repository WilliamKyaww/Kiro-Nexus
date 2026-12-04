// The profile's preferences for dates, times and the planning pages (Will, 4 December 2026,
// DEC-143): `preferences.json` in the profile, beside appearance.json. Every Nexus process on the
// profile changes it only while it holds `preferences.json.lock`, and re-reads the file under the
// lock, so a choice another window saved meanwhile is kept, as for the appearance (R7-16).
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { FastifyInstance } from "fastify";
import { DEFAULT_PREFERENCES, Preferences, PreferencesPatch, mergePreferences, preferencesFromText, serialise } from "@nexus/schema";
import { withProfileLock } from "./appearance";
import type { RouteContext } from "./app";
import { NexusError } from "./errors";
import type { AppState } from "./state";
import { atomicWrite } from "./workspace/atomic";

const fileOf = (profileDir: string) => join(profileDir, "preferences.json");

/**
 * The defaults, with the length of a new calendar event set to "no end" when the browser tests
 * ask (NEXUS_EVENT_LENGTH_DEFAULT=0), so the journeys written before DEC-143 keep their meaning.
 */
export function preferenceDefaults(): Preferences {
  const defaults = structuredClone(DEFAULT_PREFERENCES);
  const length = Number(process.env.NEXUS_EVENT_LENGTH_DEFAULT);
  if (process.env.NEXUS_EVENT_LENGTH_DEFAULT !== undefined && Number.isInteger(length) && length >= 0 && length <= 480) defaults.calendar.eventLength = length;
  return defaults;
}

export async function readPreferences(profileDir: string): Promise<Preferences> {
  try {
    return preferencesFromText(await readFile(fileOf(profileDir), "utf8"), preferenceDefaults());
  } catch {
    return preferenceDefaults();
  }
}

/** Merges the fields a user changed into the stored preferences and saves the result. */
export function updatePreferences(profileDir: string, patch: PreferencesPatch): Promise<Preferences> {
  return withProfileLock(profileDir, async () => {
    const merged = Preferences.safeParse(mergePreferences(await readPreferences(profileDir), patch));
    if (!merged.success) throw new NexusError("VALIDATION", merged.error.issues[0]?.message ?? "Those settings do not fit together.");
    await atomicWrite(fileOf(profileDir), serialise(Preferences, merged.data));
    return merged.data;
  }, { preferences: true });
}

export function preferenceRoutes(state: AppState) {
  return (app: FastifyInstance, { parse }: RouteContext) => {
    app.get("/api/v1/preferences", async () => ({ preferences: await readPreferences(state.profileDir) }));
    // Field patches only, as for the appearance: a window sends what the user changed.
    app.patch("/api/v1/preferences", async (request) => {
      const preferences = await updatePreferences(state.profileDir, parse(PreferencesPatch, request.body));
      state.publish({ type: "preferences.changed", preferences });
      return { preferences };
    });
  };
}
