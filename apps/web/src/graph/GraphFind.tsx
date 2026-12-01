import { useState } from "react";
import { Icon } from "../components/Icon";
import { kindWord, type GraphItem } from "./model";

export function GraphFind({ items, visible, choose }: { items: GraphItem[]; visible: ReadonlySet<string>; choose: (item: GraphItem) => void }) {
  const [query, setQuery] = useState("");
  const term = query.trim().toLocaleLowerCase("en-GB");
  const matches = term ? items.filter(item => [item.label, item.path, item.key].some(v => v?.toLocaleLowerCase("en-GB").includes(term))) : [];
  const select = (item: GraphItem) => { choose(item); setQuery(""); };
  return <search className="graph-find"><label><Icon name="search" /><span className="visually-hidden">Find in graph</span><input type="search" placeholder="Find in graph" value={query} onChange={e => setQuery(e.target.value)}
    onKeyDown={e => {
      if (e.key === "Escape") setQuery("");
      if (e.key === "Enter" && matches.length === 1) { e.preventDefault(); select(matches[0]!); }
    }} /></label>
    {term && <div role="region" aria-label="Graph search results">
      {!matches.length && <p role="status">No matching nodes.</p>}
      {matches.length > 30 && <p role="status">Showing the first 30 matches.</p>}
      {matches.slice(0, 30).map(item => <button type="button" className="btn" key={item.id} onClick={() => select(item)}>
        {item.label} · {kindWord(item)} · {item.path ?? item.key}{visible.has(item.id) ? "" : " · Hidden by filters"}
      </button>)}
    </div>}
  </search>;
}
