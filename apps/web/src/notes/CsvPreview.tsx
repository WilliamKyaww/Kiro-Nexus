import { useMemo } from "react";

export function csvTable(source: string) {
  const rows: string[][] = [];
  let row: string[] = [], value = "", quoted = false, endedQuote = false, clipped = false;
  function field() {
    if (row.length < 100) row.push(value);
    else clipped = true;
    value = ""; endedQuote = false;
  }
  for (let i = 0; i < source.length; i++) {
    const ch = source[i]!;
    if (quoted) {
      if (ch !== '"') value += ch;
      else if (source[i + 1] === '"') { value += '"'; i++; }
      else { quoted = false; endedQuote = true; }
    } else if (ch === ",") field();
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && source[i + 1] === "\n") i++;
      field(); rows.push(row); row = [];
      if (rows.length === 1000) { clipped ||= i + 1 < source.length; break; }
    } else if (ch === '"' && !value && !endedQuote) quoted = true;
    else if (endedQuote || ch === '"') return { rows, clipped, invalid: true };
    else value += ch;
  }
  if (rows.length < 1000 && (row.length || value || endedQuote)) { field(); rows.push(row); }
  return { rows, clipped, invalid: quoted };
}

export function CsvPreview({ source }: { source: string }) {
  const table = useMemo(() => csvTable(source), [source]);
  if (table.invalid) return <><p role="status">Invalid CSV quoting. Showing source.</p><pre className="file-source">{source}</pre></>;
  return <>
    {table.clipped && <p role="status">Showing up to 1,000 rows and 100 columns. Source contains the full file.</p>}
    <div className="csv-scroll" tabIndex={0} role="region" aria-label="CSV table">
      <table><tbody>{table.rows.map((row, i) => <tr key={i}>
        <th scope="row">{i + 1}</th>{row.map((cell, j) => <td key={j}>{cell}</td>)}
      </tr>)}</tbody></table>
    </div>
  </>;
}
