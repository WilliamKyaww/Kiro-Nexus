// The graph's settings panel (after Obsidian's graph view): filters, colour groups, display and
// forces. Kept per workspace in this browser's storage, like Obsidian's per-vault graph.json; a
// stored value that is missing, of the wrong type or out of range falls back to its default.

export const HUES = ["iris", "teal", "rose", "sky", "gold", "green", "violet", "slate"] as const;
export type Hue = (typeof HUES)[number];
export interface GraphGroup { query: string; hue: Hue }

export interface GraphSettings {
  // Filters
  search: string;
  issues: boolean;
  unlinked: boolean;
  tags: boolean;
  attachments: boolean;
  existingOnly: boolean;
  // Groups
  groups: GraphGroup[];
  folderColours: boolean;
  // Display
  arrows: boolean;
  textFade: number;
  nodeSize: number;
  linkThickness: number;
  // Forces
  centre: number;
  repel: number;
  linkForce: number;
  linkDistance: number;
}

export const DEFAULT_SETTINGS: GraphSettings = {
  search: "", issues: true, unlinked: true, tags: false, attachments: false, existingOnly: true,
  groups: [], folderColours: true,
  arrows: false, textFade: 0, nodeSize: 1, linkThickness: 1,
  centre: 0.5, repel: 10, linkForce: 1, linkDistance: 250,
};

type NumberKey = { [K in keyof GraphSettings]: GraphSettings[K] extends number ? K : never }[keyof GraphSettings];
export const RANGES: Record<NumberKey, { min: number; max: number; step: number }> = {
  textFade: { min: -3, max: 3, step: 0.1 },
  nodeSize: { min: 0.4, max: 2.5, step: 0.05 },
  linkThickness: { min: 0.3, max: 3, step: 0.05 },
  centre: { min: 0, max: 1, step: 0.01 },
  repel: { min: 0, max: 20, step: 0.1 },
  linkForce: { min: 0, max: 1, step: 0.01 },
  linkDistance: { min: 30, max: 500, step: 1 },
};
export const MAX_GROUPS = 12;

const isHue = (v: unknown): v is Hue => typeof v === "string" && (HUES as readonly string[]).includes(v);

export function sanitiseSettings(raw: unknown): GraphSettings {
  const out: GraphSettings = { ...DEFAULT_SETTINGS, groups: [] };
  if (!raw || typeof raw !== "object") return out;
  const r = raw as Record<string, unknown>;
  for (const key of Object.keys(DEFAULT_SETTINGS) as Array<keyof GraphSettings>) {
    const value = r[key], fallback = DEFAULT_SETTINGS[key];
    if (typeof fallback === "boolean" && typeof value === "boolean") (out[key] as boolean) = value;
    if (typeof fallback === "string" && typeof value === "string") (out[key] as string) = value.slice(0, 500);
    if (typeof fallback === "number" && typeof value === "number" && Number.isFinite(value)) {
      const { min, max } = RANGES[key as NumberKey];
      (out[key] as number) = Math.min(max, Math.max(min, value));
    }
  }
  if (Array.isArray(r.groups)) {
    out.groups = r.groups.flatMap((g): GraphGroup[] => {
      if (!g || typeof g !== "object") return [];
      const { query, hue } = g as Record<string, unknown>;
      return typeof query === "string" && isHue(hue) ? [{ query: query.slice(0, 500), hue }] : [];
    }).slice(0, MAX_GROUPS);
  }
  return out;
}

export const settingsKey = (workspaceId: string | undefined) => `nexus.graph.settings.${workspaceId ?? "none"}`;

export function loadSettings(workspaceId: string | undefined): GraphSettings {
  try { return sanitiseSettings(JSON.parse(localStorage.getItem(settingsKey(workspaceId)) ?? "null")); }
  catch { return sanitiseSettings(null); }
}

export function saveSettings(workspaceId: string | undefined, settings: GraphSettings): void {
  try { localStorage.setItem(settingsKey(workspaceId), JSON.stringify(settings)); } catch { /* storage full or blocked */ }
}

/** The next group's colour: the first hue no group uses yet, then round again. */
export function nextHue(groups: readonly GraphGroup[]): Hue {
  return HUES.find((h) => !groups.some((g) => g.hue === h)) ?? HUES[groups.length % HUES.length]!;
}
