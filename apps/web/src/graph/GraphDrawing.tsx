// The drawing of the graph: an SVG in which every node is a link (wireframe features,
// Requirement 12.2 and 12.3). Notes are circles and issues rounded squares, sized by their
// links; a note with no links is a dashed ring. Hovering or focusing a node selects it and
// highlights it with its neighbours and links, and the rest of the drawing steps back (as in the
// wireframe); arrow keys move along a link; Enter opens.
import { memo, useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent } from "react";
import "./graph.css";
import { Icon } from "../components/Icon";
import type { Point } from "./layout";
import { neighbourTowards, type Direction, type GraphItem } from "./model";
import { fit, pan, zoomAt } from "./viewport";

const ARROWS: Record<string, Direction> = { ArrowLeft: "left", ArrowRight: "right", ArrowUp: "up", ArrowDown: "down" };
/** Screen sizes in CSS pixels; the drawing converts them to its own units. */
const SIZE = { base: 5, perLink: 1.2, maxLinks: 11, ring: 4, hit: 11, label: 12, labelGap: 13 } as const;
/** Below this count the canvas has room to show labels for all nodes. */
export const ALL_LABELS_UP_TO = 40;

export const nodeRadius = (item: Pick<GraphItem, "neighbours">) => SIZE.base + SIZE.perLink * Math.min(item.neighbours.length, SIZE.maxLinks);
const shortLabel = (item: GraphItem) => (item.kind === "issue" ? item.key ?? item.label : item.label.length > 26 ? `${item.label.slice(0, 25)}…` : item.label);

interface NodeProps {
  item: GraphItem;
  at: Point;
  /** User units per screen pixel. */
  px: number;
  /** From 1 down to 0.45: smaller shapes when many nodes share little screen space. */
  crowd: number;
  state: "hot" | "near" | null;
  selected: boolean;
  onEnter: (id: string) => void;
  onOpen: (item: GraphItem, event: MouseEvent<Element>) => void;
  onKey: (item: GraphItem, event: KeyboardEvent<Element>) => void;
  onPointer: (type: string) => void;
}

function labelPosition(text: string, at: Point, r: number, px: number, width: number, height: number) {
  const size = SIZE.label * px;
  const half = text.length * size * 0.3;
  const margin = 4 * px;
  const x = 2 * (half + margin) >= width ? width / 2 : Math.min(Math.max(at.x, half + margin), width - half - margin);
  const below = at.y + r + SIZE.labelGap * px;
  const y = below + margin <= height ? below : at.y - r - 6 * px;
  return { x, y, half: half + margin, size };
}

/** A note's colour group: its top-level folder, hashed to one of the data hues (nexus-refresh). */
const FOLDER_HUES = ["iris", "teal", "rose", "sky", "gold", "green", "violet", "slate"];
export function folderHue(path: string | null | undefined): string | null {
  if (!path || !path.includes("/")) return null;
  const folder = path.split("/")[0]!.toLowerCase();
  let h = 0;
  for (const ch of folder) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return FOLDER_HUES[h % FOLDER_HUES.length]!;
}

const NodeMark = memo(function NodeMark({ item, at, px, crowd, state, selected, onEnter, onOpen, onKey, onPointer }: NodeProps) {
  const r = nodeRadius(item) * px * crowd;
  const ring = r + SIZE.ring * px;
  const side = r * 0.9; // a square's half side, so it looks about as big as a circle of radius r
  const hue = item.kind === "note" ? folderHue(item.path) : null;
  const classes = ["graph-node", `is-${item.kind}`, item.unlinked ? "is-unlinked" : null, state ? `is-${state}` : null, selected ? "is-selected" : null, hue ? `is-foldered hue-${hue}` : null].filter(Boolean).join(" ");
  return (
    <a
      href={item.href}
      className={classes}
      data-id={item.id}
      aria-label={item.name}
      onMouseEnter={() => onEnter(item.id)}
      onFocus={() => onEnter(item.id)}
      onPointerDown={(e) => onPointer(e.pointerType)}
      onClick={(e) => onOpen(item, e)}
      onKeyDown={(e) => onKey(item, e)}
    >
      <circle className="graph-hit" cx={at.x} cy={at.y} r={Math.max(ring, SIZE.hit * px * crowd)} />
      {item.kind === "note" ? (
        <>
          <circle className="graph-ring" cx={at.x} cy={at.y} r={ring} />
          <circle className="graph-shape" cx={at.x} cy={at.y} r={r} strokeDasharray={item.unlinked ? `${3 * px} ${2.5 * px}` : undefined} />
        </>
      ) : (
        <>
          <rect className="graph-ring" x={at.x - side - SIZE.ring * px} y={at.y - side - SIZE.ring * px} width={2 * (side + SIZE.ring * px)} height={2 * (side + SIZE.ring * px)} rx={5 * px} />
          <rect className="graph-shape" x={at.x - side} y={at.y - side} width={2 * side} height={2 * side} rx={3.5 * px} />
        </>
      )}
    </a>
  );
});

const EdgeLine = memo(function EdgeLine({ a, b, hot }: { a: Point; b: Point; hot: boolean }) {
  return <line className={hot ? "graph-edge is-hot" : "graph-edge"} x1={a.x} y1={a.y} x2={b.x} y2={b.y} />;
});

export interface GraphDrawingProps {
  path?: string[];
  centreOn?: { id: string };
  items: GraphItem[];
  pairs: Array<readonly [string, string]>;
  positions: ReadonlyMap<string, Point>;
  width: number;
  height: number;
  selected: string | null;
  hot: string | null;
  onSelect: (id: string) => void;
  onHot: (id: string | null) => void;
  onOpen: (item: GraphItem) => void;
}

export function GraphDrawing({ items, pairs, positions, width, height, selected, hot, onSelect, onHot, onOpen, centreOn, path }: GraphDrawingProps) {
  const svg = useRef<SVGSVGElement>(null);
  const [camera, setCamera] = useState(fit);
  useEffect(() => {
    const at = centreOn && positions.get(centreOn.id);
    if (at) setCamera(c => ({ ...c, x: at.x / width, y: at.y / height }));
  }, [centreOn, positions, width, height]);
  const drag = useRef<{ id: number; x: number; y: number } | null>(null);
  const centre = (id: string | null) => {
    const at = id && positions.get(id);
    if (at) setCamera(c => ({ ...c, x: at.x / width, y: at.y / height }));
  };
  useEffect(() => {
    const el = svg.current;
    if (!el) return;
    const wheel = (event: WheelEvent) => {
      const matrix = el.getScreenCTM();
      if (!matrix || !event.deltaY) return;
      event.preventDefault();
      const point = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse());
      setCamera(c => zoomAt(c, event.deltaY < 0 ? 1.2 : 1 / 1.2, point.x / width, point.y / height));
    };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
  }, [width, height]);
  const pointer = useRef<string | null>(null);
  // How many drawing units one CSS pixel is, so shapes, strokes and labels keep their screen size.
  const [viewport, setViewport] = useState({ width: 0, height: 0 });
  const basePx = viewport.width && viewport.height ? Math.max(width / viewport.width, height / viewport.height) : 1;
  const px = basePx / camera.zoom;
  const spanX = (viewport.width ? viewport.width * basePx : width) / camera.zoom;
  const spanY = (viewport.height ? viewport.height * basePx : height) / camera.zoom;
  useEffect(() => {
    const el = svg.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => {
      if (!entry) return;
      const { width, height } = entry.contentRect;
      if (width && height) setViewport({ width, height });
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const visible = useMemo(() => new Set(items.map((i) => i.id)), [items]);
  const route = useMemo(() => new Map(path?.map((id, i) => [id, i])), [path]);
  const hotItem = hot ? items.find((i) => i.id === hot) ?? null : null;
  const near = new Set(hotItem?.neighbours ?? []);
  const showAll = items.length <= ALL_LABELS_UP_TO;
  const area = viewport.width * viewport.height;
  const crowd = area > 0 ? Math.min(1, Math.max(0.45, Math.sqrt(area / Math.max(1, items.length)) / 44)) : 1;
  const labelBudget = Math.max(8, Math.min(38, Math.floor(area / 12000)));
  const prominent = useMemo(() => [...items].filter(item => !item.unlinked)
    .sort((a, b) => b.neighbours.length - a.neighbours.length).map(item => item.id), [items]);
  const labelled = new Set(prominent.slice(0, labelBudget));
  // Preserve the focused and selected labels first, then use spare space for their neighbours
  // or the most connected notes. Drawing coordinates let the same test work at each zoom.
  const labels = items.flatMap(item => {
    const at = positions.get(item.id);
    const strong = route.has(item.id) || item.id === hot || item.id === selected;
    if (!at || !(showAll || (!hotItem && labelled.has(item.id)) || strong || near.has(item.id))) return [];
    const text = shortLabel(item);
    return [{ id: item.id, text, strong, near: near.has(item.id),
      ...labelPosition(text, at, nodeRadius(item) * px * crowd, px, width, height) }];
  }).sort((a, b) => Number(b.strong) - Number(a.strong) || Number(b.near) - Number(a.near));
  const placed: typeof labels = [];
  for (const label of labels) {
    if (!label.strong && (placed.length >= labelBudget || placed.some(other =>
      Math.abs(label.x - other.x) < label.half + other.half && Math.abs(label.y - other.y) < label.size + 3 * px))) continue;
    placed.push(label);
  }

  // The handlers read the latest props through a ref, so they stay the same function and the
  // memoised nodes re-render only when their own state changes (500 nodes, Requirement 12.6).
  const latest = useRef({ selected, positions, visible, onSelect, onHot, onOpen });
  latest.current = { selected, positions, visible, onSelect, onHot, onOpen };
  const enter = useCallback((id: string) => { latest.current.onSelect(id); latest.current.onHot(id); }, []);
  const pointerDown = useCallback((type: string) => { pointer.current = type; }, []);
  const open = useCallback((item: GraphItem, e: MouseEvent<Element>) => {
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    const touch = pointer.current === "touch";
    pointer.current = null;
    // On a touch screen, which has no hover, the first tap shows the item and a second opens it.
    if (touch && latest.current.selected !== item.id) { enter(item.id); return; }
    latest.current.onOpen(item);
  }, [enter]);
  const key = useCallback((item: GraphItem, e: KeyboardEvent<Element>) => {
    const direction = ARROWS[e.key];
    if (direction) {
      e.preventDefault();
      const to = neighbourTowards(item, direction, latest.current.positions, latest.current.visible);
      if (to) svg.current?.querySelector<SVGAElement>(`[data-id="${CSS.escape(to)}"]`)?.focus({ preventScroll: true });
    } else if (e.key === "Enter") {
      e.preventDefault();
      latest.current.onOpen(item);
    }
  }, []);

  return (
    <><div className="graph-viewport-tools" role="group" aria-label="Graph viewport">
      <button className="btn" type="button" aria-label="Zoom in" title="Zoom in" onClick={() => setCamera(c => zoomAt(c, 1.25))} disabled={camera.zoom >= 8}><Icon name="plus" /></button>
      <output aria-label="Graph zoom">{Math.round(camera.zoom * 100)}%</output>
      <button className="btn" type="button" aria-label="Zoom out" title="Zoom out" onClick={() => setCamera(c => zoomAt(c, 0.8))} disabled={camera.zoom <= 0.5}><Icon name="minus" /></button>
      <button className="btn graph-fit" type="button" aria-label="Fit graph" title="Fit graph" onClick={() => setCamera(fit)}><Icon name="fit" /></button>
      <button className="btn" type="button" aria-label="Centre selected" title="Centre selected" disabled={!selected || !visible.has(selected)} onClick={() => centre(selected)}><Icon name="target" /></button>
    </div><svg
      ref={svg}
      className={hotItem ? "graph-svg is-focusing" : "graph-svg"}
      tabIndex={0}
      viewBox={`${width * camera.x - spanX / 2} ${height * camera.y - spanY / 2} ${spanX} ${spanY}`}
      onKeyDown={e => {
        if (e.target !== e.currentTarget) return;
        const step = 0.1 / camera.zoom;
        if (e.key === "Home") setCamera(fit);
        else if (e.key === "+" || e.key === "=") setCamera(c => zoomAt(c, 1.25));
        else if (e.key === "-") setCamera(c => zoomAt(c, 0.8));
        else if (ARROWS[e.key]) setCamera(c => pan(c, e.key === "ArrowRight" ? step : e.key === "ArrowLeft" ? -step : 0, e.key === "ArrowDown" ? step : e.key === "ArrowUp" ? -step : 0));
        else return;
        e.preventDefault();
      }}
      onPointerDown={e => {
        if (e.button !== 0 || !e.isPrimary || (e.target as Element).closest("a")) return;
        drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={e => {
        const start = drag.current;
        if (!start || start.id !== e.pointerId) return;
        const dx = (start.x - e.clientX) * px / width, dy = (start.y - e.clientY) * px / height;
        drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
        setCamera(c => pan(c, dx, dy));
      }}
      onLostPointerCapture={() => { drag.current = null; }}
      role="group"
      aria-label="Notes and issues, joined by their links"
      aria-describedby="graph-keys"
      onMouseLeave={() => onHot(null)}
      onBlur={(e) => { if (!svg.current?.contains(e.relatedTarget as Node | null)) onHot(null); }}
    >
      <g className="graph-edges" aria-hidden="true">
        {pairs.map(([a, b]) => {
          const pa = positions.get(a), pb = positions.get(b);
          if (!pa || !pb || !visible.has(a) || !visible.has(b)) return null;
          const onRoute = route.has(a) && route.has(b) && Math.abs(route.get(a)! - route.get(b)!) === 1;
          return <EdgeLine key={`${a}\u0000${b}`} a={pa} b={pb} hot={route.size ? onRoute : hot === a || hot === b} />;
        })}
      </g>
      <g className="graph-nodes">
        {items.map((item) => {
          const at = positions.get(item.id);
          if (!at) return null;
          const state = route.has(item.id) || item.id === hot ? "hot" : near.has(item.id) ? "near" : null;
          return (
            <NodeMark
              key={item.id}
              item={item}
              at={at}
              px={px}
              crowd={crowd}
              state={state}
              selected={item.id === selected}
              onEnter={enter}
              onOpen={open}
              onKey={key}
              onPointer={pointerDown}
            />
          );
        })}
      </g>
      {/* Labels above every node, so a neighbour drawn later cannot cover them. */}
      <g className="graph-labels" aria-hidden="true">
        {placed.map(label => <text key={label.id} x={label.x} y={label.y} fontSize={label.size} strokeWidth={2.5 * px}
          className={label.strong ? "graph-label is-strong" : hotItem && !label.near ? "graph-label is-dim" : "graph-label"}>{label.text}</text>)}
      </g>
    </svg></>
  );
}
