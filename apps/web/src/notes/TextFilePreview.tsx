import { useMemo, useState } from "react";
import { CsvPreview } from "./CsvPreview";
import { StaticHtml } from "./StaticHtml";

// Validate the syntax, then format the original tokens. Serialising parsed
// JavaScript values would drop duplicate keys and alter numeric literals.
function formattedJson(source: string) {
  try { JSON.parse(source); } catch { return { text: source, notice: "Invalid JSON. Showing the original text." }; }
  const parts: string[] = [];
  const tokens = source.match(/"(?:\\[\s\S]|[^"\\])*"|[{}\[\],:]|[^\s{}\[\],:"]+/g) ?? [];
  let depth = 0, length = 0;
  const newline = () => "\n" + "  ".repeat(Math.min(depth, 40));
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i]!;
    let part = t;
    if (t === "{" || t === "[") {
      depth++;
      if (tokens[i + 1] !== (t === "{" ? "}" : "]")) part += newline();
    } else if (t === "}" || t === "]") {
      depth--;
      if (tokens[i - 1] !== (t === "}" ? "{" : "[")) part = newline() + t;
    } else if (t === ",") part += newline();
    else if (t === ":") part += " ";
    length += part.length;
    if (length > 2 * 1024 * 1024) return { text: source, notice: "Formatted text exceeds the display limit. Showing source." };
    parts.push(part);
  }
  return { text: parts.join(""), notice: null };
}

export function TextFilePreview({ extension, source }: { extension: string; source: string }) {
  const html = extension === "html" || extension === "htm";
  const [raw, setRaw] = useState(html);
  const formatted = useMemo(() => extension === "json" && !raw ? formattedJson(source) : null, [extension, raw, source]);
  return <>
    {(html || ["json", "csv"].includes(extension)) && <div className="seg" role="group" aria-label="Preview mode">
      <button aria-pressed={!raw} onClick={() => setRaw(false)}>Reading</button>
      <button aria-pressed={raw} onClick={() => setRaw(true)}>Source</button>
    </div>}
    {formatted?.notice && <p role="status">{formatted.notice}</p>}
    {html && !raw ? <StaticHtml source={source} /> : extension === "csv" && !raw ? <CsvPreview source={source} /> : <pre className="file-source">{formatted?.text ?? source}</pre>}
  </>;
}
