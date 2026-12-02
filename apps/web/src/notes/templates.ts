// Note templates (nexus-refresh D5, after Obsidian's core Templates): any note in the workspace's
// templates/ folder can start a new note. Placeholders are filled in the workspace zone.

export const TEMPLATE_FOLDER = "templates";

/** Notes under templates/, sorted by name. */
export function templatePaths(paths: readonly string[]): string[] {
  return paths.filter((p) => p.toLowerCase().startsWith(`${TEMPLATE_FOLDER}/`) && /\.md$/i.test(p))
    .sort((a, b) => a.localeCompare(b, "en-GB", { sensitivity: "base" }));
}

/** "templates/Meeting notes.md" → "Meeting notes". */
export function templateName(path: string): string {
  return path.slice(TEMPLATE_FOLDER.length + 1).replace(/\.md$/i, "");
}

/** The template today's note uses, if the workspace has one: templates/daily.md, any case. */
export function dailyTemplate(paths: readonly string[]): string | null {
  return templatePaths(paths).find((p) => /^daily( note)?$/i.test(templateName(p))) ?? null;
}

export interface TemplateValues { title: string; date: string; time: string; weekday: string }

/** Values for a moment in a zone: date as YYYY-MM-DD, time as HH:mm, weekday in English. */
export function templateValues(title: string, timeZone: string, now = new Date()): TemplateValues {
  const part = (options: Intl.DateTimeFormatOptions, locale = "en-GB") => new Intl.DateTimeFormat(locale, { timeZone, ...options }).format(now);
  return {
    title,
    date: part({ year: "numeric", month: "2-digit", day: "2-digit" }, "en-CA"),
    time: part({ hour: "2-digit", minute: "2-digit", hourCycle: "h23" }),
    weekday: part({ weekday: "long" }),
  };
}

/**
 * Fills {{title}}, {{date}}, {{time}} and {{weekday}} (any case, spaces allowed inside the
 * braces). Unknown placeholders stay as they are. A template without a top-level heading gets
 * the title as one, so the new note has a name.
 */
export function fillTemplate(template: string, values: TemplateValues): string {
  const filled = template.replace(/\{\{\s*(title|date|time|weekday)\s*\}\}/gi, (_, key: string) => values[key.toLowerCase() as keyof TemplateValues]);
  return /^# \S/m.test(filled) ? filled : `# ${values.title}\n\n${filled}`;
}
