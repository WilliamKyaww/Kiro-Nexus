// Note properties (nexus-refresh D5, after Obsidian's Properties and Notion's page properties): a
// YAML front matter block at the very top of a note, between two `---` lines. Nexus reads the
// simple shapes people write by hand and leaves anything else exactly as it is, read-only.
import { frontMatterEnd } from "@nexus/markdown";

export type PropertyValue = string | string[];
export interface Property { key: string; value: PropertyValue }

export interface FrontMatter {
  /** Index of the closing `---` (or `...`) line; the block is lines 0 to `end`. */
  end: number;
  /** The properties, or null when the block uses YAML that Nexus does not edit. */
  properties: Property[] | null;
  /** The lines between the fences, as written. */
  raw: string;
}

const KEY = /^([A-Za-z_][\w -]{0,63}?)\s*:(?:\s+(.*)|\s*)$/;
const ITEM = /^\s+-\s+(.*)$|^\s+-\s*$/;
export const PROPERTY_KEY = /^[A-Za-z_][\w -]{0,63}$/;

function unquote(value: string): string | null {
  const v = value.trim();
  if (v.startsWith('"')) return v.length > 1 && v.endsWith('"') ? v.slice(1, -1).replace(/\\(["\\])/g, "$1") : null;
  if (v.startsWith("'")) return v.length > 1 && v.endsWith("'") ? v.slice(1, -1).replace(/''/g, "'") : null;
  // Maps, block scalars, anchors, tags and comments are left as written: saving would lose them.
  if (/^[{|>&*!%@`#]/.test(v) || /\s#/.test(v)) return null;
  return v;
}

function scalarOrList(value: string): PropertyValue | null {
  const v = value.trim();
  if (!v.startsWith("[")) return unquote(v);
  if (!v.endsWith("]") || v.slice(1, -1).includes("[")) return null;
  const inner = v.slice(1, -1).trim();
  if (!inner) return [];
  const items = inner.split(",").map(unquote);
  return items.every((i): i is string => i !== null) ? items : null;
}

/** The front matter at the top of a note, if it has one (the same rule as the shared heading parser). */
export function readFrontMatter(text: string): FrontMatter | null {
  const lines = text.split(/\r?\n/);
  const end = frontMatterEnd(lines);
  if (end < 1) return null;
  const inner = lines.slice(1, end);
  const raw = inner.join("\n");
  const properties: Property[] = [];
  let ok = true;
  for (let i = 0; i < inner.length && ok; i++) {
    const line = inner[i]!;
    if (!line.trim()) continue;
    const m = KEY.exec(line);
    if (!m || properties.some((p) => p.key === m[1])) { ok = false; break; }
    const key = m[1]!;
    if (m[2] !== undefined && m[2].trim() !== "") {
      const value = scalarOrList(m[2]);
      if (value === null) ok = false;
      else properties.push({ key, value });
      continue;
    }
    // `key:` then indented `- item` lines is a list; with none it is an empty value.
    const items: string[] = [];
    while (i + 1 < inner.length && ITEM.test(inner[i + 1]!)) {
      const item = unquote(ITEM.exec(inner[++i]!)![1] ?? "");
      if (item === null) { ok = false; break; }
      items.push(item);
    }
    properties.push({ key, value: items.length ? items : "" });
  }
  return { end, properties: ok ? properties : null, raw };
}

/** A value as YAML: plain where that reads back the same, otherwise double-quoted. */
function yamlScalar(value: string): string {
  const plain = value !== "" && !/^[\s\-?:,[\]{}#&*!|>'"%@`]|\s$|: | #|^(true|false|null|yes|no|on|off|~)$/i.test(value);
  return plain ? value : `"${value.replace(/["\\]/g, "\\$&")}"`;
}

export function writeFrontMatter(properties: readonly Property[]): string {
  const lines = properties.flatMap(({ key, value }) => Array.isArray(value)
    ? value.length ? [`${key}:`, ...value.map((v) => `  - ${yamlScalar(v)}`)] : [`${key}: []`]
    : [value === "" ? `${key}:` : `${key}: ${yamlScalar(value)}`]);
  return ["---", ...lines, "---"].join("\n");
}

/** The note with its properties replaced (or added at the top, or removed when there are none). */
export function withProperties(text: string, properties: readonly Property[]): string {
  const fm = readFrontMatter(text);
  const body = fm ? text.split(/\r?\n/).slice(fm.end + 1).join("\n") : text;
  if (!properties.length) return body.replace(/^\n/, "");
  return `${writeFrontMatter(properties)}\n${fm ? body : body.replace(/^(?!\n)/, "\n")}`;
}

/** The same text with the block's lines blank, so the preview keeps every other line number. */
export function maskFrontMatter(text: string, fm: FrontMatter): string {
  const lines = text.split(/\r?\n/);
  for (let i = 0; i <= fm.end; i++) lines[i] = "";
  return lines.join("\n");
}
