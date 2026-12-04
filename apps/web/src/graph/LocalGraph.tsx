// The local graph beside a note (after Obsidian's local graph): the note at the centre and what
// it links with, laid out by the same forces as the full graph, with labels. Depth goes from
// one to five steps; incoming and outgoing links can each be left out; neighbour links add the
// links among nodes the same number of steps out; tags add the note's tags as nodes. Colours
// follow the graph's colour groups and its Colour nodes choice: cluster, folder or type (DEC-126).
// The drawing is for the pointer; the list
// under it holds the same items as links, for the keyboard and screen readers.
import { useId, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useNavigate } from "react-router";
import { noteNodeId, type GraphView, type WorkspaceView } from "@nexus/schema";
import { api } from "../api";
import { ErrorNote } from "../components/ErrorNote";
import { Icon } from "../components/Icon";
import { Toggle } from "../components/Toggle";
import "./graph.css";
import { clusterGraph } from "./clusters";
import { COLOUR_CLASS, nodeColours } from "./colours";
import { Simulation } from "./layout";
import { buildModel } from "./model";
import { DEFAULT_SETTINGS, loadSettings } from "./settings";
import { localPairs, neighbourhood } from "./traversal";

const PREFS_KEY = "nexus.graph.local";
interface LocalPrefs { depth: number; incoming: boolean; outgoing: boolean; neighbours: boolean; tags: boolean }
const DEFAULTS: LocalPrefs = { depth: 1, incoming: true, outgoing: true, neighbours: false, tags: false };
function loadPrefs(): LocalPrefs {
  try {
    const raw = JSON.parse(localStorage.getItem(PREFS_KEY) ?? "null") as Partial<LocalPrefs> | null;
    const flag = (v: unknown, d: boolean) => (typeof v === "boolean" ? v : d);
    return {
      depth: typeof raw?.depth === "number" && raw.depth >= 1 && raw.depth <= 5 ? Math.round(raw.depth) : DEFAULTS.depth,
      incoming: flag(raw?.incoming, DEFAULTS.incoming), outgoing: flag(raw?.outgoing, DEFAULTS.outgoing), neighbours: flag(raw?.neighbours, DEFAULTS.neighbours),
      tags: flag(raw?.tags, DEFAULTS.tags),
    };
  } catch { return DEFAULTS; }
}

// About the details panel's width in pixels, so the labels draw near their CSS size.
const W = 220, H = 180;
const short = (label: string) => (label.length > 22 ? `${label.slice(0, 21)}…` : label);
/** Up to this many items every node is labelled; past it only the note and what the pointer is on. */
const LABEL_ALL_UP_TO = 12;

export function LocalGraph({ path }: { path: string }) {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [prefs, setPrefsState] = useState(loadPrefs);
  const setPrefs = (patch: Partial<LocalPrefs>) => setPrefsState((p) => {
    const next = { ...p, ...patch };
    try { localStorage.setItem(PREFS_KEY, JSON.stringify(next)); } catch { /* storage blocked */ }
    return next;
  });
  const [hot, setHot] = useState<string | null>(null);
  const depthId = useId();
  const graph = useQuery({ queryKey: ["graph"], enabled: open, queryFn: () => api.get<GraphView>("/graph") });
  const model = useMemo(() => graph.data && buildModel(graph.data, { tags: prefs.tags }), [graph.data, prefs.tags]);
  // The graph's own colours: its colour groups (by name; a group that searches text needs the
  // graph page) and Colour nodes, as last set for this workspace. The clusters come from the
  // whole graph, so a note keeps the colour it has there.
  const workspace = useQuery({ queryKey: ["workspace"], enabled: open, queryFn: () => api.get<WorkspaceView>("/workspace") });
  const workspaceId = workspace.data?.workspace?.workspaceId;
  const colours = useMemo(() => {
    const settings = workspaceId ? loadSettings(workspaceId) : DEFAULT_SETTINGS;
    return nodeColours(model, settings, undefined, model && settings.colourBy === "cluster" ? clusterGraph(model) : null);
  }, [model, workspaceId]);
  const root = noteNodeId(path);
  const directions = useMemo(() => ({ incoming: prefs.incoming, outgoing: prefs.outgoing }), [prefs.incoming, prefs.outgoing]);
  const visits = useMemo(() => (model ? neighbourhood(model, root, prefs.depth, directions) : []), [model, root, prefs.depth, directions]);
  const pairs = useMemo(() => (model ? localPairs(model, visits, directions, prefs.neighbours) : []), [model, visits, directions, prefs.neighbours]);
  const positions = useMemo(() => {
    const s = new Simulation(visits.map((v) => v.id), pairs, { width: W, height: H, padding: 22, pinned: new Map([[root, { x: W / 2, y: H / 2 }]]) });
    return s.settle().positions();
  }, [visits, pairs, root]);
  const near = new Set<string>(hot ? pairs.flatMap(([a, b]) => (a === hot ? [b] : b === hot ? [a] : [])) : []);
  const labelled = (id: string) => id === root || id === hot || (hot ? near.has(id) && near.size <= LABEL_ALL_UP_TO : visits.length <= LABEL_ALL_UP_TO);

  return <section className="details-group note-graph" aria-label="Local graph">
    <details onToggle={e => setOpen(e.currentTarget.open)}><summary>Local graph</summary>
      {open && <>
        <div className="local-graph-controls">
          <div className="gs-slider">
            <div className="gs-slider-head"><label htmlFor={depthId}>Depth</label><output htmlFor={depthId}>{prefs.depth} {prefs.depth === 1 ? "step" : "steps"}</output></div>
            <input id={depthId} type="range" min={1} max={5} step={1} value={prefs.depth} aria-valuetext={`${prefs.depth} ${prefs.depth === 1 ? "step" : "steps"}`}
              onChange={e => setPrefs({ depth: Number(e.target.value) })} />
          </div>
          <div className="gs-row"><span>Incoming links</span><Toggle size="sm" label="Incoming links" checked={prefs.incoming} onChange={incoming => setPrefs({ incoming })} title="Notes and issues that link to this note" /></div>
          <div className="gs-row"><span>Outgoing links</span><Toggle size="sm" label="Outgoing links" checked={prefs.outgoing} onChange={outgoing => setPrefs({ outgoing })} title="Notes and issues this note links to" /></div>
          <div className="gs-row"><span>Neighbour links</span><Toggle size="sm" label="Neighbour links" checked={prefs.neighbours} onChange={neighbours => setPrefs({ neighbours })} title="Links among the notes the same number of steps out" /></div>
          <div className="gs-row"><span>Tags</span><Toggle size="sm" label="Tags" checked={prefs.tags} onChange={tags => setPrefs({ tags })} title="Show this note's tags, and the notes that share them a step further out" /></div>
        </div>
        {graph.error && <ErrorNote error={graph.error} />}
        {graph.isPending && <p role="status">Loading graph…</p>}
        {model && <>
          <svg viewBox={`0 0 ${W} ${H}`} className={hot ? "local-graph is-focusing" : "local-graph"} aria-hidden="true" onMouseLeave={() => setHot(null)}>
            {pairs.map(([a, b]) => {
              const p = positions.get(a), q = positions.get(b);
              return p && q ? <line key={a + "|" + b} x1={p.x} y1={p.y} x2={q.x} y2={q.y} className={hot === a || hot === b ? "graph-edge is-hot" : "graph-edge"} /> : null;
            })}
            {visits.map(v => {
              const p = positions.get(v.id)!, item = model.byId.get(v.id)!;
              const r = v.depth === 0 ? 5.5 : 2.5 + 0.9 * Math.sqrt(Math.min(item.neighbours.length, 30));
              const state = v.id === hot ? " is-hot" : near.has(v.id) ? " is-near" : "";
              const colour = colours.get(v.id);
              const hue = colour ? ` ${COLOUR_CLASS[colour.source]} hue-${colour.hue}` : "";
              return <g key={v.id} className={`local-node is-${item.kind}${v.depth === 0 ? " is-root" : ""}${state}${hue}`}
                onMouseEnter={() => setHot(v.id)} onClick={() => { if (v.depth > 0) navigate(item.href); }}>
                <circle cx={p.x} cy={p.y} r={r}><title>{item.label}</title></circle>
                {labelled(v.id) && <text x={p.x} y={p.y + r + 10}>{short(item.label)}</text>}
              </g>;
            })}
          </svg>
          {visits.length < 2 ? <p>No connected items.</p> : <ul className="outline" aria-label="Connected items">
            {visits.slice(1).map(v => {
              const item = model.byId.get(v.id)!, via = model.byId.get(v.via!)!;
              return <li key={v.id}><Link to={item.href}>{item.label}</Link><small> · {via.relations.get(v.id)?.join(", ")}
                {v.depth >= 2 && " via " + via.label}</small></li>;
            })}
          </ul>}
        </>}
      </>}
    </details>
    <Link className="mini-graph" to={`/graph?focus=${encodeURIComponent(root)}`}><Icon name="graph" />Show in graph</Link>
  </section>;
}
