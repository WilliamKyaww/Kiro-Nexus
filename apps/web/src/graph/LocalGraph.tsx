import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router";
import { noteNodeId, type GraphView } from "@nexus/schema";
import { api } from "../api";
import { ErrorNote } from "../components/ErrorNote";
import { Icon } from "../components/Icon";
import { buildModel } from "./model";
import { neighbourhood } from "./traversal";

export function LocalGraph({ path }: { path: string }) {
  const [open, setOpen] = useState(false), [depth, setDepth] = useState(1);
  const graph = useQuery({ queryKey: ["graph"], enabled: open, queryFn: () => api.get<GraphView>("/graph") });
  const model = useMemo(() => graph.data && buildModel(graph.data), [graph.data]);
  const root = noteNodeId(path);
  const visits = useMemo(() => model ? neighbourhood(model, root, depth) : [], [model, root, depth]);
  const positions = useMemo(() => {
    const points = new Map([[root, { x: 100, y: 100 }]]);
    for (const level of [1, 2]) {
      const ring = visits.filter(v => v.depth === level);
      const radius = level === 2 ? 88 : depth === 2 ? 45 : 76;
      ring.forEach((v, i) => {
        const angle = i * Math.PI * 2 / ring.length - Math.PI / 2;
        points.set(v.id, { x: 100 + radius * Math.cos(angle), y: 100 + radius * Math.sin(angle) });
      });
    }
    return points;
  }, [visits, root, depth]);
  return <section className="details-group note-graph" aria-label="Local graph">
    <details onToggle={e => setOpen(e.currentTarget.open)}><summary>Local graph</summary>
      {open && <><div className="seg" role="group" aria-label="Neighbourhood depth">
        {[1, 2].map(n => <button key={n} aria-pressed={n === depth} onClick={() => setDepth(n)}>{n} {n === 1 ? "step" : "steps"}</button>)}
      </div>
      {graph.error && <ErrorNote error={graph.error} />}
      {graph.isPending && <p role="status">Loading graph…</p>}
      {model && <><svg viewBox="0 0 200 200" className="local-graph" aria-hidden="true">
        {model.pairs.map(([a, b]) => {
          const p = positions.get(a), q = positions.get(b);
          return p && q ? <line key={a + "|" + b} x1={p.x} y1={p.y} x2={q.x} y2={q.y} className="graph-edge" /> : null;
        })}
        {visits.map(v => { const p = positions.get(v.id)!; return <circle key={v.id} cx={p.x} cy={p.y} r={v.depth === 0 ? 7 : 4}>
          <title>{model.byId.get(v.id)!.label}</title></circle>; })}
      </svg>
      {visits.length < 2 ? <p>No connected items.</p> : <ul className="outline" aria-label="Connected items">
        {visits.slice(1).map(v => {
          const item = model.byId.get(v.id)!, via = model.byId.get(v.via!)!;
          return <li key={v.id}><Link to={item.href}>{item.label}</Link><small> · {via.relations.get(v.id)?.join(", ")}
            {v.depth === 2 && " via " + via.label}</small></li>;
        })}
      </ul>}</>}
      </>}
    </details>
    <Link className="mini-graph" to={`/graph?focus=${encodeURIComponent(root)}`}><Icon name="graph" />Show in graph</Link>
  </section>;
}
