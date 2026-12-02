// Stream D (wireframe features, Requirement 12): the graph of notes and issues. The drawing is
// laid out in the browser (graph/layout.ts) from `GET /graph`; `?focus=<node id>` selects a node.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useNavigate, useSearchParams } from "react-router";
import type { GraphView } from "@nexus/schema";
import { api } from "../api";
import { ErrorNote } from "../components/ErrorNote";
import "../graph/graph.css";
import { GraphDrawing } from "../graph/GraphDrawing";
import { GraphList } from "../graph/GraphList";
import { GraphFind } from "../graph/GraphFind";
import { connectionPath } from "../graph/traversal";
import { GraphSide } from "../graph/GraphSide";
import { layoutGraph, type Point } from "../graph/layout";
import { buildModel, summary, visibleItems, type GraphItem } from "../graph/model";
import { ChatBesidePage } from "../ask/chatSlot";

/** Below this width the drawing is turned to portrait, so it fills a phone screen. */
const NARROW = "(max-width: 640px)";

function useNarrow(): boolean {
  const [narrow, setNarrow] = useState(() => typeof window !== "undefined" && window.matchMedia(NARROW).matches);
  useEffect(() => {
    const query = window.matchMedia(NARROW);
    const change = () => setNarrow(query.matches);
    query.addEventListener("change", change);
    return () => query.removeEventListener("change", change);
  }, []);
  return narrow;
}

export function GraphPage() {
  const graph = useQuery({ queryKey: ["graph"], queryFn: () => api.get<GraphView>("/graph") });
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const focusParam = params.get("focus");
  const narrow = useNarrow();
  const [showIssues, setShowIssues] = useState(true);
  const [showUnlinked, setShowUnlinked] = useState(true);
  const [asList, setAsList] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [centreOn, setCentreOn] = useState<{ id: string }>();
  const [endpoints, setEndpoints] = useState({ from: "", to: "" });
  const [hot, setHot] = useState<string | null>(null);
  const [missing, setMissing] = useState<string | null>(null);
  const drawingBox = useRef<HTMLDivElement>(null);

  const model = useMemo(() => (graph.data ? buildModel(graph.data) : null), [graph.data]);
  // The layout covers every node, so the filters hide nodes without moving the others.
  const layout = useMemo(() => (model ? layoutGraph(model.items.map((i) => i.id), model.pairs) : null), [model]);
  const shown = useMemo(() => {
    if (!layout) return null;
    if (!narrow) return layout;
    const positions = new Map<string, Point>([...layout.positions].map(([id, p]) => [id, { x: p.y, y: p.x }]));
    return { width: layout.height, height: layout.width, positions };
  }, [layout, narrow]);
  const items = useMemo(() => (model ? visibleItems(model, { issues: showIssues, unlinked: showUnlinked }) : []), [model, showIssues, showUnlinked]);
  const inView = useMemo(() => new Set(items.map((i) => i.id)), [items]);
  const connection = useMemo(() => model && endpoints.from && endpoints.to ? connectionPath(model, inView, endpoints.from, endpoints.to) : null, [model, inView, endpoints]);

  // ?focus=<node id> selects that node once its graph has loaded, and focuses it in the drawing.
  const applied = useRef<string | null>(null);
  useEffect(() => {
    if (!model || !focusParam || applied.current === focusParam) return;
    applied.current = focusParam;
    if (!model.byId.has(focusParam)) { setMissing(focusParam); return; }
    setMissing(null);
    setSelected(focusParam);
    setHot(focusParam);
    requestAnimationFrame(() => drawingBox.current?.querySelector<SVGAElement>(`[data-id="${CSS.escape(focusParam)}"]`)?.focus({ preventScroll: true }));
  }, [model, focusParam]);

  const open = useCallback((item: GraphItem) => {
    // Keep the node in this page's address, so Back returns to it selected.
    applied.current = item.id;
    setParams({ focus: item.id }, { replace: true });
    navigate(item.href);
  }, [navigate, setParams]);

  const selectedItem = selected ? model?.byId.get(selected) ?? null : null;
  const hidden = model ? model.items.length - items.length : 0;

  const drawn = !!(model && shown && model.items.length > 0);

  // The wireframe's view: the title and summary with the filters beside them, then the canvas
  // and its side panel, with the key under the canvas (UI port, phase 2).
  return (
    <section className="page graph-page" aria-labelledby="graph-h">
      <header className="view-head graph-head">
        <div className="graph-title">
          <h1 id="graph-h">Graph</h1>
          {drawn ? (
            <p className="sub graph-summary">
              {summary(model!)}
              {hidden > 0 ? ` ${hidden === 1 ? "1 item is" : `${hidden} items are`} hidden by the filters.` : ""}
            </p>
          ) : null}
        </div>
        {drawn ? (
          <div className="graph-toolbar">
            <fieldset className="graph-filters">
              <legend className="visually-hidden">Show</legend>
              <label className="graph-toggle"><input type="checkbox" checked={showIssues} onChange={(e) => setShowIssues(e.target.checked)} />Issues</label>
              <label className="graph-toggle"><input type="checkbox" checked={showUnlinked} onChange={(e) => setShowUnlinked(e.target.checked)} />Unlinked notes</label>
            </fieldset>
            <button type="button" className="btn graph-list-button" aria-pressed={asList} onClick={() => setAsList((v) => !v)}>Show as list</button>
          </div>
        ) : null}
        <ChatBesidePage />
      </header>
      {graph.error ? <ErrorNote error={graph.error} /> : null}
      {graph.isPending ? <p className="muted" role="status">Loading the graph…</p> : null}
      {model && model.items.length === 0 ? (
        <div className="graph-empty">
          <p>There is nothing to draw yet. Notes and issues appear here, joined by their links.</p>
          <p><Link to="/notes">Go to Notes</Link> or <Link to="/projects">Projects</Link> to add one.</p>
        </div>
      ) : null}
      {drawn && model && shown ? (
        <>
          <GraphFind items={model.items} visible={inView} choose={item => {
            if (item.kind === "issue") setShowIssues(true);
            if (item.unlinked) setShowUnlinked(true);
            setAsList(false); setSelected(item.id); setHot(item.id); setMissing(null); setCentreOn({ id: item.id });
            applied.current = item.id;
            setParams({ focus: item.id }, { replace: true });
            requestAnimationFrame(() => drawingBox.current?.querySelector<SVGAElement>(`[data-id="${CSS.escape(item.id)}"]`)?.focus({ preventScroll: true }));
          }} />
          {missing ? <p className="notice" role="status">The item asked for is not in this workspace’s graph.</p> : null}
          {asList ? (
            <GraphList items={items} model={model} />
          ) : (
            <>
              <div className="graph-body">
                <div className="graph-canvas" ref={drawingBox}>
                  {items.length > 0 ? (
                    <GraphDrawing
                      items={items}
                      pairs={model.pairs}
                      positions={shown.positions}
                      width={shown.width}
                      height={shown.height}
                      selected={selected}
                      centreOn={centreOn}
                      path={connection?.path}
                      hot={hot}
                      onSelect={setSelected}
                      onHot={setHot}
                      onOpen={open}
                    />
                  ) : <p className="graph-none muted">The filters hide every item.</p>}
                </div>
                <GraphSide item={selectedItem} model={model} hiddenByFilter={!!selectedItem && !inView.has(selectedItem.id)} />
              </div>
              <ul className="graph-legend" aria-label="Key">
                <li><svg aria-hidden="true" viewBox="0 0 16 16"><circle className="graph-legend-note" cx="8" cy="8" r="5.5" /></svg>Note</li>
                <li><svg aria-hidden="true" viewBox="0 0 16 16"><rect className="graph-legend-issue" x="2.5" y="2.5" width="11" height="11" rx="2.5" /></svg>Issue</li>
                <li><svg aria-hidden="true" viewBox="0 0 16 16"><circle className="graph-legend-unlinked" cx="8" cy="8" r="5" strokeDasharray="2.6 2" /></svg>Note with no links</li>
                <li className="graph-keys-hint" id="graph-keys">On the canvas, arrow keys pan. On a node, arrow keys follow links and Enter opens.</li>
              </ul>
            </>
          )}
          <details className="graph-connection"><summary>Explain a connection</summary>
            <div className="row">{(["from", "to"] as const).map(end => <label key={end}>{end === "from" ? "From node" : "To node"}
              <select value={endpoints[end]} onChange={e => setEndpoints({ ...endpoints, [end]: e.target.value })}>
                <option value="">Choose a node</option>{model.items.map(item => <option key={item.id} value={item.id}>
                  {item.label} · {item.path ?? item.key}</option>)}
              </select></label>)}</div>
            {connection && <div role="status">
              {!inView.has(endpoints.from) || !inView.has(endpoints.to) ? "A selected node is hidden by the filters." :
                connection.limited ? "Search limit reached. Narrow the visible graph." :
                !connection.path.length ? "No path between these visible nodes." :
                <ol aria-label="Connection path">{connection.path.map((id, i) => {
                  const item = model.byId.get(id)!;
                  return <li key={id}>{i > 0 && <span>{model.byId.get(connection.path[i - 1]!)!.relations.get(id)?.join(", ")} → </span>}
                    <Link to={item.href}>{item.label}</Link></li>;
                })}</ol>}
            </div>}
          </details>
        </>
      ) : null}
    </section>
  );
}
