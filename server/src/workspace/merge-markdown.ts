import { fromMarkdown } from "mdast-util-from-markdown";
import { dirname, join, relative } from "node:path/posix";
import type { RootContent } from "mdast";
import { NexusError } from "../errors";

const equal = (a: string, b: string) => process.platform === "win32" ? a.toLowerCase() === b.toLowerCase() : a === b;
const encode = (value: string) => encodeURIComponent(value).replace(/[()]/g, c => "%" + c.charCodeAt(0).toString(16));
export function markdownDestinations(content: string, path: string, from: string, to: string, mapHeading: (fragment: string) => string) {
  const nextPath = equal(path, from) ? to : path;
  const edits: Array<{ start: number; end: number; text: string }> = [];
  const definitions = new Set<string>();
  if (!content.includes("]")) return { content, definitions, changed: false };
  const stack: RootContent[] = [...fromMarkdown(content).children];
  while (stack.length) {
    const node = stack.pop()!;
    if ("children" in node) stack.push(...node.children);
    if (node.type !== "link" && node.type !== "image" && node.type !== "definition") continue;
    if (node.type === "definition") definitions.add(node.identifier);
    const url = node.url;
    if (!url || /^(?:[a-zA-Z][a-zA-Z0-9+.-]*:|[/\\])/.test(url)) continue;
    const [, route = "", query = "", fragment] = /^([^?#]*)(\?[^#]*)?(?:#(.*))?$/.exec(url) ?? [];
    let decoded: string;
    try { decoded = decodeURIComponent(route); } catch { throw new NexusError("CONFLICT", `Check the malformed relative URL in ${path}.`); }
    const old = route ? join(dirname(path), decoded) : path;
    if (!equal(old, from) && dirname(nextPath) === dirname(path)) continue;
    const target = equal(old, from) ? to : old;
    const newRoute = !route && nextPath === target ? "" : relative(dirname(nextPath), target).split("/").map(encode).join("/");
    const newHash = fragment === undefined ? "" : "#" + (equal(old, from) && fragment ? encode(mapHeading(decodeURIComponent(fragment))) : fragment);
    const newUrl = newRoute + query + newHash;
    if (newUrl === url) continue;
    const start = node.position?.start.offset, end = node.position?.end.offset;
    if (start === undefined || end === undefined) throw new NexusError("CONFLICT", "Could not locate a Markdown destination.");
    const span = content.slice(start, end);
    const offsets: number[] = [];
    for (let i = span.indexOf(url); i >= 0; i = span.indexOf(url, i + url.length)) {
      if (/\](?:\(|:)\s*<?$/.test(span.slice(0, i)) && /^(?:$|[>\s)])/.test(span.slice(i + url.length))) offsets.push(i);
    }
    if (offsets.length !== 1) throw new NexusError("CONFLICT", `Update the escaped or ambiguous Markdown URL in ${path} before merging.`);
    const offset = start + offsets[0]!;
    edits.push({ start: offset, end: offset + url.length, text: newUrl });
  }
  for (const e of edits.sort((a, b) => b.start - a.start)) content = content.slice(0, e.start) + e.text + content.slice(e.end);
  return { content, definitions, changed: edits.length > 0 };
}
