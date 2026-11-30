// The drawing of the graph: an SVG in which every node is a link (wireframe features,
// Requirement 12.2 and 12.3). Notes are circles and issues rounded squares, sized by their
// links; a note with no links is a dashed ring. Hovering or focusing a node selects it and
// highlights it with its neighbours and links, and the rest of the drawing steps back (as in the
// wireframe); arrow keys move along a link; Enter opens.
import { memo, useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent } from "react";
import "./graph.css";
import type { Point } from "./layout";
import { neighbourTowards, type Direction, type GraphItem } from "./model";
import { fit, pan, zoomAt } from "./viewport";

const ARROWS: Record<string, Direction> = { ArrowLeft: "left", ArrowRight: "right", ArrowUp: "up", ArrowDown: "down" };
/** Screen sizes in CSS pixels; the drawing converts them to its own units. */
const SIZE = { base: 7, perLink: 2, maxLinks: 10, ring: 4.5, hit: 12, label: 12, labelGap: 15 } as const;
/** Every label is drawn up to this many nodes in view; beyond it, only those of the highlighted ones. */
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

/**
 * A label under its node, moved sideways or above it where it would leave the drawing. Its width
 * is estimated from the number of characters (about 0.6 em each).
 */
function NodeLabel({ text, at, r, px, bw, bh, strong, dim }: { text: string; at: Point; r: number; px: number; bw: number; bh: number; strong: boolean; dim: boolean }) {
  const size = SIZE.label * px;
  const half = text.length * size * 0.3;
  const margin = 4 * px;
  const x = 2 * (half + margin) >= bw ? bw / 2 : Math.min(Math.max(at.x, half + margin), bw - half - margin);
  const below = at.y + r + SIZE.labelGap * px;
  const y = below + margin <= bh ? below : at.y - r - 6 * px;
  return <text className={strong ? "graph-label is-strong" : dim ? "graph-label is-dim" : "graph-label"} x={x} y={y} fontSize={size} strokeWidth={4 * px}>{text}</text>;
}

const NodeMark = memo(function NodeMark({ item, at, px, crowd, state, selected, onEnter, onOpen, onKey, onPointer }: NodeProps) {
  const r = nodeRadius(item) * px * crowd;
  const ring = r + SIZE.ring * px;
  const side = r * 0.9; // a square's half side, so it looks about as big as a circle of radius r
  const classes = ["graph-node", `is-${item.kind}`, item.unlinked ? "is-unlinked" : null, state ? `is-${state}` : null, selected ? "is-selected" : null].filter(Boolean).join(" ");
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
  const [basePx, setPx] = useState(1);
  const px = basePx / camera.zoom;
  const [area, setArea] = useState(0);
  useEffect(() => {
    const el = svg.current;
    if (!el) return;
    const measure = () => { const box = el.getBoundingClientRect(); if (box.width > 0) { setPx(width / box.width); setArea(box.width * box.height); } };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [width]);

  const visible = useMemo(() => new Set(items.map((i) => i.id)), [items]);
  const route = useMemo(() => new Map(path?.map((id, i) => [id, i])), [path]);
  const hotItem = hot ? items.find((i) => i.id === hot) ?? null : null;
  const near = new Set(hotItem?.neighbours ?? []);
  const showAll = items.length <= ALL_LABELS_UP_TO;
  const crowd = area > 0 ? Math.min(1, Math.max(0.45, Math.sqrt(area / Math.max(1, items.length)) / 44)) : 1;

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
      if (to) svg.current?.querySelector<SVGAElement>(`[data-id="${CSS.escape(to)}"]`)?.focus();
    } else if (e.key === "Enter") {
      e.preventDefault();
      latest.current.onOpen(item);
    }
  }, []);

  return (
    <><div className="graph-viewport-tools" role="group" aria-label="Graph viewport">
      <button className="btn" onClick={() => setCamera(c => zoomAt(c, 1.25))} disabled={camera.zoom >= 8}>Zoom in</button>
      <button className="btn" onClick={() => setCamera(c => zoomAt(c, 0.8))} disabled={camera.zoom <= 0.5}>Zoom out</button>
      <button className="btn" onClick={() => setCamera(fit)}>Fit graph</button>
      <button className="btn" disabled={!selected || !visible.has(selected)} onClick={() => centre(selected)}>Centre selected</button>
      <output aria-label="Graph zoom">{Math.round(camera.zoom * 100)}%</output>
    </div><svg
      ref={svg}
      className={hotItem ? "graph-svg is-focusing" : "graph-svg"}
      tabIndex={0}
      viewBox={`${width * (camera.x - 0.5 / camera.zoom)} ${height * (camera.y - 0.5 / camera.zoom)} ${width / camera.zoom} ${height / camera.zoom}`}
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
        {items.map((item) => {
          const at = positions.get(item.id);
          const strong = route.has(item.id) || item.id === hot || item.id === selected;
          if (!at || !(showAll || strong || near.has(item.id))) return null;
          return <NodeLabel key={item.id} text={shortLabel(item)} at={at} r={nodeRadius(item) * px * crowd} px={px} bw={width} bh={height} strong={strong} dim={!!hotItem && item.id !== hot && !near.has(item.id)} />;
        })}
      </g>
    </svg></>
  );
}
