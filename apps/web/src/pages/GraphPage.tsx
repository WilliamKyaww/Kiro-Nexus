// Stream D (wireframe features, Requirement 12): the graph of notes and issues, drawn after
// Obsidian's graph view. The drawing is laid out in the browser by a live simulation
// (graph/useSimulation.ts) from `GET /graph`; `?focus=<node id>` selects a node and
// `?search=<query>` sets the search filter. The gear in the canvas corner opens the settings:
// filters, colour groups, display and forces, kept per workspace.
// After Manuscript's graph (Will, 3 December 2026, DEC-126): a row of filters and Colour by under
// the title, nodes coloured by cluster with a key of the clusters and of the kinds of line, and an
// Insights panel beside the drawing whose suggestions light up their nodes.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate, useSearchParams } from "react-router";
import type { GraphCreatedView, GraphTextView, GraphView, WorkspaceView } from "@nexus/schema";
import { api } from "../api";
import { ErrorNote } from "../components/ErrorNote";
import "../graph/graph.css";
import { clusterGraph, insights, type Insight } from "../graph/clusters";
import { clusterHue, nodeColours } from "../graph/colours";
import { edgeStyle, GraphDrawing, type EdgeStyle } from "../graph/GraphDrawing";
import { GraphList } from "../graph/GraphList";
import { GraphFind } from "../graph/GraphFind";
import { connectionPath } from "../graph/traversal";
import { GraphSide } from "../graph/GraphSide";
import { GraphSettingsButton, GraphSettingsPanel } from "../graph/GraphSettings";
import type { Point } from "../graph/layout";
import { buildModel, pairKey, summary, visibleItems, type GraphItem } from "../graph/model";
import { matchesQuery, needsText, parseQuery } from "../graph/query";
import { COLOUR_BY, COLOUR_BY_WORDS, DEFAULT_SETTINGS, loadSettings, saveSettings, type ColourBy, type GraphSettings } from "../graph/settings";
import { ANIMATE_UP_TO, useReducedMotion, useSimulation } from "../graph/useSimulation";
import { ChatBesidePage } from "../ask/chatSlot";

/** Below this width the drawing is turned to portrait, so it fills a phone screen. */
const NARROW = "(max-width: 640px)";
const PANEL_KEY = "nexus.graph.panel";
/** The clusters named in the key under the filters: those with a hue of their own. */
const KEYED_CLUSTERS = 7;
const INSIGHT_WORDS: Record<Insight["kind"], string> = { bridge: "Bridge", connection: "Connection", cluster: "Cluster" };
const EDGE_WORDS: Record<EdgeStyle, string> = { link: "link", mention: "mention", extra: "tag or attachment" };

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

/** The settings for the open workspace, read from and written back to this browser's storage. */
function useGraphSettings(): [GraphSettings, (patch: Partial<GraphSettings>) => void] {
  const workspace = useQuery({ queryKey: ["workspace"], queryFn: () => api.get<WorkspaceView>("/workspace") });
  const id = workspace.data?.workspace?.workspaceId;
  const [state, setState] = useState<{ for: string | undefined; settings: GraphSettings }>(() => ({ for: id, settings: id ? loadSettings(id) : DEFAULT_SETTINGS }));
  if (id && state.for !== id) setState({ for: id, settings: loadSettings(id) });
  const update = useCallback((patch: Partial<GraphSettings>) => setState((s) => {
    const settings = { ...s.settings, ...patch };
    if (s.for) saveSettings(s.for, settings);
    return { ...s, settings };
  }), []);
  return [state.settings, update];
}

export function GraphPage() {
  const [settings, update] = useGraphSettings();
  const graph = useQuery({
    queryKey: settings.attachments ? ["graph", "files"] : ["graph"],
    queryFn: () => api.get<GraphView>(settings.attachments ? "/graph?files=1" : "/graph"),
    placeholderData: (previous) => previous,
  });
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const focusParam = params.get("focus");
  const narrow = useNarrow();
  const reduced = useReducedMotion();
  const [panelOpen, setPanelOpen] = useState(() => { try { return localStorage.getItem(PANEL_KEY) === "1"; } catch { return false; } });
  const togglePanel = useCallback(() => setPanelOpen((open) => { try { localStorage.setItem(PANEL_KEY, open ? "0" : "1"); } catch { /* storage blocked */ } return !open; }), []);
  const closePanel = useCallback(() => { setPanelOpen(false); try { localStorage.setItem(PANEL_KEY, "0"); } catch { /* storage blocked */ } }, []);
  const [asList, setAsList] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [centreOn, setCentreOn] = useState<{ id: string }>();
  const [endpoints, setEndpoints] = useState({ from: "", to: "" });
  const [hot, setHot] = useState<string | null>(null);
  const [missing, setMissing] = useState<string | null>(null);
  const drawingBox = useRef<HTMLDivElement>(null);

  // ?search=<query> (a tag node's link) sets the search filter, then leaves the address.
  const searchParam = params.get("search");
  useEffect(() => {
    if (searchParam === null) return;
    update({ search: searchParam });
    const next = new URLSearchParams(params);
    next.delete("search");
    setParams(next, { replace: true });
  }, [searchParam, params, setParams, update]);

  const model = useMemo(() => (graph.data ? buildModel(graph.data, { tags: settings.tags, files: settings.attachments, missing: !settings.existingOnly }) : null),
    [graph.data, settings.tags, settings.attachments, settings.existingOnly]);
  const query = useMemo(() => parseQuery(settings.search), [settings.search]);
  // The notes' and issues' text, fetched only while the search or a colour group reads it.
  const wantsText = needsText(query) || settings.groups.some((g) => needsText(parseQuery(g.query)));
  const text = useQuery({
    queryKey: ["graph", "text"],
    queryFn: () => api.get<GraphTextView>("/graph/text"),
    enabled: wantsText && !!model,
    placeholderData: (previous) => previous,
  });
  const texts = wantsText ? text.data?.texts : undefined;
  const textOf = useCallback((id: string) => texts?.[id], [texts]);
  // Clusters of the notes and issues, and what they suggest (DEC-126). The filters do not change them.
  const clustering = useMemo(() => (model ? clusterGraph(model) : null), [model]);
  const suggestions = useMemo(() => (model && clustering ? insights(model, clustering) : []), [model, clustering]);
  // A node's colour: the first colour group whose search finds it, otherwise as Colour by says.
  const { groups, colourBy } = settings;
  const colours = useMemo(() => nodeColours(model, { groups, colourBy }, textOf, clustering), [model, groups, colourBy, textOf, clustering]);
  // The nodes an insight or a cluster in the key lights up, until a click on the empty canvas.
  const [lit, setLit] = useState<{ key: string; nodes: ReadonlySet<string> } | null>(null);
  const clearLit = useCallback(() => setLit(null), []);

  // The layout covers what the switches show (DEC-135), so a hidden kind leaves no hole: turning
  // one on or off re-forms the drawing from where it is. A search only hides, so typing never
  // moves the drawing. Each cluster's members are drawn together.
  const ids = useMemo(() => (model ? visibleItems(model, { issues: settings.issues, unlinked: settings.unlinked }).map((i) => i.id) : []), [model, settings.issues, settings.unlinked]);
  const forces = useMemo(() => ({ centre: settings.centre, repel: settings.repel, link: settings.linkForce, distance: settings.linkDistance }),
    [settings.centre, settings.repel, settings.linkForce, settings.linkDistance]);
  const live = useSimulation(ids, model?.pairs ?? [], forces, { animate: !reduced, groups: clustering?.of });
  const canAnimate = !reduced && ids.length <= ANIMATE_UP_TO;
  // On a narrow screen the drawing is turned to portrait, x for y.
  const shown = useMemo(() => {
    if (!narrow) return { width: live.width, height: live.height, positions: live.positions };
    const positions = new Map<string, Point>([...live.positions].map(([id, p]) => [id, { x: p.y, y: p.x }]));
    return { width: live.height, height: live.width, positions };
  }, [live.positions, live.width, live.height, narrow]);
  const drag = useCallback((id: string, at: Point) => live.drag(id, narrow ? { x: at.y, y: at.x } : at), [live, narrow]);
  const items = useMemo(() => (model ? visibleItems(model, { issues: settings.issues, unlinked: settings.unlinked, query, textOf }) : []), [model, settings.issues, settings.unlinked, query, textOf]);
  // Animate plays the notes and issues in the order they were made (after Obsidian's time-lapse).
  const client = useQueryClient();
  const replay = live.replay;
  const animate = useCallback(async () => {
    let created: Record<string, string> = {};
    try {
      created = (await client.fetchQuery({ queryKey: ["graph", "created"], queryFn: () => api.get<GraphCreatedView>("/graph/created"), staleTime: 30_000 })).created;
    } catch { /* without the times, the drawing builds outward from the most linked nodes */ }
    replay(created);
  }, [client, replay]);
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
    // A tag shows the notes that have it, here.
    if (item.kind === "tag") { update({ search: `tag:${item.label.replace(/^#/, "")}` }); return; }
    // Keep the node in this page's address, so Back returns to it selected.
    applied.current = item.id;
    setParams({ focus: item.id }, { replace: true });
    navigate(item.href);
  }, [navigate, setParams, update]);

  const selectedItem = selected ? model?.byId.get(selected) ?? null : null;
  const hidden = model ? model.items.length - items.length : 0;
  const extras = useMemo(() => (graph.data ? {
    tags: new Set(graph.data.nodes.flatMap((n) => (n.tags ?? []).map((t) => t.toLowerCase()))).size,
    files: graph.data.files?.length ?? (settings.attachments ? 0 : undefined),
    missing: graph.data.unresolved?.length ?? 0,
  } : undefined), [graph.data, settings.attachments]);

  const drawn = !!(model && model.items.length > 0);
  const panel = panelOpen ? (
    <GraphSettingsPanel settings={settings} onChange={update} onClose={closePanel} onAnimate={() => void animate()} canAnimate={canAnimate}
      readingText={wantsText && text.isFetching} textError={wantsText && !!text.error}
      extrasShown={extras ? { tags: extras.tags, files: extras.files ?? 1, missing: extras.missing } : undefined} />
  ) : null;
  const kinds = new Set(items.map((i) => i.kind));
  // The kinds of line in view, for the key above the drawing.
  const lines = new Set<EdgeStyle>();
  for (const [a, b] of model?.pairs ?? []) if (inView.has(a) && inView.has(b)) lines.add(edgeStyle(model!.kinds.get(pairKey(a, b))));
  const keyed = colourBy === "cluster" ? clustering?.clusters.slice(0, KEYED_CLUSTERS) ?? [] : [];
  /** Show in graph: light up the insight's nodes, select its subject and bring it to the centre. */
  const show = (insight: Insight) => {
    const item = model?.byId.get(insight.focus);
    if (!item) return;
    if (item.kind === "issue" && !settings.issues) update({ issues: true });
    if (query && !matchesQuery(query, item, textOf(item.id))) update({ search: "" });
    setAsList(false); setMissing(null); setHot(null);
    setSelected(item.id);
    setLit({ key: insight.id, nodes: new Set(insight.nodes) });
    setCentreOn({ id: item.id });
    applied.current = item.id;
    setParams({ focus: item.id }, { replace: true });
  };
  const toggleCluster = (key: string, nodes: string[]) => setLit((now) => (now?.key === key ? null : { key, nodes: new Set(nodes) }));

  const find = drawn && model ? (
    <GraphFind items={model.items} visible={inView} choose={item => {
      if (item.kind === "issue") update({ issues: true });
      if (item.kind === "note" && item.unlinked) update({ unlinked: true });
      if (query && !matchesQuery(query, item, textOf(item.id))) update({ search: "" });
      setAsList(false); setSelected(item.id); setHot(item.id); setMissing(null); setCentreOn({ id: item.id }); setLit(null);
      applied.current = item.id;
      setParams({ focus: item.id }, { replace: true });
      requestAnimationFrame(() => drawingBox.current?.querySelector<SVGAElement>(`[data-id="${CSS.escape(item.id)}"]`)?.focus({ preventScroll: true }));
    }} />
  ) : null;
  const check = (label: string, key: "issues" | "tags" | "attachments" | "unlinked", hint: string) => (
    <label className="graph-check" title={hint}><input type="checkbox" checked={settings[key]} onChange={(e) => update({ [key]: e.target.checked })} />{label}</label>
  );

  // After Manuscript's graph (DEC-126): the title and what the page is for, with Find and "Show as
  // list" beside them; a row of filters and Colour by; then the drawing, with its clusters and
  // kinds of line above it, beside the Insights panel and the selected item.
  return (
    <section className="page graph-page" aria-labelledby="graph-h">
      <header className="view-head graph-head">
        <div className="graph-title">
          <h1 id="graph-h">Graph</h1>
          <p className="sub">How your notes and issues connect, and what that suggests looking at.</p>
        </div>
        {drawn ? (
          <div className="graph-toolbar">
            {find}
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
      {drawn && model ? (
        <>
          <div className="graph-filter-row">
            <div className="graph-checks" role="group" aria-label="Show in the graph">
              {check("Issues", "issues", "Issues, joined to the notes that mention them or that they link to")}
              {check("Tags", "tags", "Each tag of the notes and issues, as a node")}
              {check("Attachments", "attachments", "Files that notes link to")}
              {check("Unlinked notes", "unlinked", "Notes with no links")}
            </div>
            <select className="graph-colour-by" aria-label="Colour nodes" value={colourBy} onChange={(e) => update({ colourBy: e.target.value as ColourBy })}>
              {COLOUR_BY.map((by) => <option key={by} value={by}>{COLOUR_BY_WORDS[by]}</option>)}
            </select>
            <p className="graph-summary">
              {summary(model)}
              {hidden > 0 ? ` ${hidden === 1 ? "1 item is" : `${hidden} items are`} hidden by the filters.` : ""}
            </p>
          </div>
          {missing ? <p className="notice" role="status">The item asked for is not in this workspace’s graph.</p> : null}
          {asList ? (
            <div className="graph-list-wrap">
              <div className="graph-settings-anchor is-list">
                <GraphSettingsButton open={panelOpen} onToggle={togglePanel} />
                {panel}
              </div>
              <GraphList items={items} model={model} />
            </div>
          ) : (
            <>
              <div className="graph-body">
                <div className="graph-canvas" ref={drawingBox}>
                  <div className="graph-canvas-head">
                    {keyed.length ? (
                      <ul className="graph-clusters" aria-label="Clusters">
                        {keyed.map((cluster) => {
                          const key = `cluster:${cluster.hub}`;
                          return (
                            <li key={key}>
                              <button type="button" className={`graph-cluster hue-${clusterHue(cluster.index)}`} aria-pressed={lit?.key === key}
                                title={lit?.key === key ? "Show every cluster" : `Light up this cluster, named after ${cluster.name}, its most linked member`}
                                onClick={() => toggleCluster(key, cluster.members)}>
                                <span className="graph-cluster-dot" aria-hidden="true" />
                                <span className="graph-cluster-name">{cluster.name}</span>
                                <span className="graph-cluster-count"><span className="visually-hidden">, </span>{cluster.members.length}<span className="visually-hidden"> items</span></span>
                              </button>
                            </li>
                          );
                        })}
                      </ul>
                    ) : null}
                    {lit ? <button type="button" className="btn graph-unlight" onClick={clearLit}>Show all</button> : null}
                  </div>
                  <div className="graph-settings-anchor">
                    <GraphSettingsButton open={panelOpen} onToggle={togglePanel} />
                    {panel}
                  </div>
                  {items.length > 0 ? (
                    <GraphDrawing
                      items={items}
                      pairs={model.pairs}
                      kinds={model.kinds}
                      directed={model.directed}
                      highlight={lit?.nodes ?? null}
                      onBackground={clearLit}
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
                      display={settings}
                      colours={colours}
                      settling={live.settling}
                      revealed={live.revealed}
                      onGrab={live.grab}
                      onDrag={drag}
                      onRelease={live.release}
                    />
                  ) : <p className="graph-none muted">The filters hide every item.</p>}
                  {/* The kinds of line, in the drawing's lower corner as a map's key is (DEC-135). */}
                  {lines.size && items.length > 0 ? (
                    <ul className="graph-lines" aria-label="Kinds of link">
                      {(["link", "mention", "extra"] as const).filter((style) => lines.has(style)).map((style) => (
                        <li key={style}><svg aria-hidden="true" viewBox="0 0 24 8"><line className={`graph-line-key is-${style}`} x1="1" y1="4" x2="23" y2="4" /></svg>{EDGE_WORDS[style]}</li>
                      ))}
                    </ul>
                  ) : null}
                </div>
                <div className="graph-rail">
                  <section className="graph-insights" aria-labelledby="graph-insights-h">
                    <h2 id="graph-insights-h">Insights</h2>
                    {suggestions.length ? (
                      <ul className="graph-insight-list">
                        {suggestions.map((insight) => {
                          const target = insight.open ? model.byId.get(insight.open) : undefined;
                          return (
                            <li key={insight.id} className={`graph-insight is-${insight.kind}${lit?.key === insight.id ? " is-lit" : ""}`}>
                              <p className="graph-insight-title"><span className="graph-insight-kind">{INSIGHT_WORDS[insight.kind]}</span> {insight.title}</p>
                              <p className="graph-insight-detail">{insight.detail}</p>
                              <div className="graph-insight-actions">
                                <button type="button" className="btn" aria-pressed={lit?.key === insight.id} onClick={() => show(insight)}>Show in graph</button>
                                {target ? <Link className="btn" to={target.href}>Open</Link> : null}
                              </div>
                            </li>
                          );
                        })}
                      </ul>
                    ) : <p className="muted graph-insight-none">Suggestions appear here once notes and issues link to each other.</p>}
                  </section>
                  <GraphSide item={selectedItem} model={model} hiddenByFilter={!!selectedItem && !inView.has(selectedItem.id)} />
                </div>
              </div>
              <ul className={colourBy === "kind" ? "graph-legend" : "graph-legend is-plain"} aria-label="Key">
                <li><svg aria-hidden="true" viewBox="0 0 16 16"><circle className="graph-legend-note" cx="8" cy="8" r="5" /></svg>Note</li>
                <li><svg aria-hidden="true" viewBox="0 0 16 16"><rect className="graph-legend-issue" x="3" y="3" width="10" height="10" rx="2.5" /></svg>Issue</li>
                <li><svg aria-hidden="true" viewBox="0 0 16 16"><circle className="graph-legend-unlinked" cx="8" cy="8" r="5" /></svg>Note with no links</li>
                {kinds.has("tag") ? <li><svg aria-hidden="true" viewBox="0 0 16 16"><circle className="graph-legend-tag" cx="8" cy="8" r="4" /></svg>Tag</li> : null}
                {kinds.has("file") ? <li><svg aria-hidden="true" viewBox="0 0 16 16"><path className="graph-legend-file" d="M8 2.5L13.5 8L8 13.5L2.5 8Z" /></svg>Attachment</li> : null}
                {kinds.has("missing") ? <li><svg aria-hidden="true" viewBox="0 0 16 16"><circle className="graph-legend-missing" cx="8" cy="8" r="4.5" /></svg>Note not yet written</li> : null}
                <li className="graph-keys-hint" id="graph-keys">Drag a node to move it. On the canvas, arrow keys pan. On a node, arrow keys follow links and Enter opens.</li>
              </ul>
            </>
          )}
          <details className="graph-connection"><summary>Explain a connection</summary>
            <div className="row">{(["from", "to"] as const).map(end => <label key={end}>{end === "from" ? "From node" : "To node"}
              <select value={endpoints[end]} onChange={e => setEndpoints({ ...endpoints, [end]: e.target.value })}>
                <option value="">Choose a node</option>{model.items.map(item => <option key={item.id} value={item.id}>
                  {item.label} · {item.path ?? item.key ?? item.kind}</option>)}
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
