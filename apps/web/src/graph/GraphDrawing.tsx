// The drawing of the graph: an SVG in which every node is a link (wireframe features,
// Requirement 12.2 and 12.3), drawn after Obsidian's graph view. Notes are dots and issues
// rounded squares, sized by their links; a note with no links is a dashed ring. With the
// settings panel's filters, tags are small dots, attachments diamonds and notes not yet written
// dotted rings. Hovering or focusing a node selects it, lights it with its neighbours and links,
// and the rest of the drawing steps back; arrow keys move along a link; Enter opens. A node can be
// dragged, and the others respond. Labels fade in as the view zooms in, after the text fade
// threshold; arrows show which way each link points. After Manuscript's graph (DEC-126) labels
// sit beside their nodes, a mention's line is dashed and a tag's dotted, and the nodes an insight
// or a cluster lights up stay bright while the rest turns grey (DEC-135).
import { memo, useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent, type PointerEvent } from "react";
import "./graph.css";
import { Icon } from "../components/Icon";
import { COLOUR_CLASS, type NodeColour } from "./colours";
import { graphLabel } from "./label";
import type { Point } from "./layout";
import { neighbourTowards, pairKey, type Direction, type GraphItem, type LinkKind } from "./model";
import { fit, pan, zoomAt, type Camera } from "./viewport";

/**
 * How a link is drawn (DEC-126, after Manuscript's stated, inferred and ambiguous lines): a link
 * someone made is solid, a mention of an issue's key dashed, a tag or attachment dotted.
 */
export type EdgeStyle = "link" | "mention" | "extra";
export const edgeStyle = (kind: LinkKind | undefined): EdgeStyle => (kind === "mention" ? "mention" : kind === "tag" || kind === "file" ? "extra" : "link");

const ARROWS: Record<string, Direction> = { ArrowLeft: "left", ArrowRight: "right", ArrowUp: "up", ArrowDown: "down" };
/**
 * Screen sizes in CSS pixels; the drawing converts them to its own units. A node grows with the
 * square root of its links (DEC-135): a note with one link is small and a hub of 60 about four
 * times as wide.
 */
const SIZE = { base: 2, perLink: 1.55, maxLinks: 80, ring: 3.5, hit: 11, label: 12, labelGap: 5, arrow: 5.5 } as const;
/** Below this count the canvas has room to show labels for all nodes. */
export const ALL_LABELS_UP_TO = 40;
/** A press that moves further than this, in CSS pixels, drags the node instead of opening it. */
const DRAG_START = 4;
/**
 * Leaving a node ends its highlight after this many milliseconds (DEC-135), unless the pointer
 * reaches another node first, so crossing the gap between two nodes does not flash.
 */
const LEAVE_MS = 150;

export interface DisplaySettings { arrows: boolean; textFade: number; nodeSize: number; linkThickness: number }
export const DEFAULT_DISPLAY: DisplaySettings = { arrows: false, textFade: 0, nodeSize: 1, linkThickness: 1 };

export const nodeRadius = (item: Pick<GraphItem, "neighbours">, scale = 1) => scale * (SIZE.base + SIZE.perLink * Math.sqrt(Math.min(item.neighbours.length, SIZE.maxLinks)));
const shortLabel = (item: GraphItem) => (item.kind === "issue" ? item.key ?? item.label : graphLabel(item.label));
const clamp = (v: number, low: number, high: number) => Math.min(high, Math.max(low, v));

interface NodeProps {
  item: GraphItem;
  at: Point;
  /** The node's radius in drawing units. */
  r: number;
  /** User units per screen pixel. */
  px: number;
  state: "hot" | "near" | null;
  selected: boolean;
  /** Lit by an insight or a cluster while the rest steps back. */
  lit: boolean;
  colour: NodeColour | null;
  onEnter: (id: string) => void;
  onLeave: (id: string) => void;
  onOpen: (item: GraphItem, event: MouseEvent<Element>) => void;
  onKey: (item: GraphItem, event: KeyboardEvent<Element>) => void;
}

/**
 * A label beside its node, as Manuscript draws them (DEC-126): to the right, or to the left when
 * it would run past the drawing's right edge. `cx`, `cy` and `half` are its box, for overlaps.
 */
function labelPosition(text: string, at: Point, r: number, px: number, width: number) {
  const size = SIZE.label * px;
  const long = text.length * size * 0.56;
  const gap = SIZE.labelGap * px;
  const left = at.x + r + gap + long > width && at.x - r - gap - long >= 0;
  const x = left ? at.x - r - gap : at.x + r + gap;
  return { x, y: at.y + size * 0.36, anchor: left ? "end" as const : "start" as const, cx: left ? x - long / 2 : x + long / 2, cy: at.y, half: long / 2 + 3 * px, size };
}

const NodeMark = memo(function NodeMark({ item, at, r, px, state, selected, lit, colour, onEnter, onLeave, onOpen, onKey }: NodeProps) {
  const ring = r + SIZE.ring * px;
  const side = r * 0.9; // a square's half side, so it looks about as big as a circle of radius r
  const classes = ["graph-node", `is-${item.kind}`, item.unlinked ? "is-unlinked" : null, state ? `is-${state}` : null, selected ? "is-selected" : null,
    lit ? "is-lit" : null, colour ? `${COLOUR_CLASS[colour.source]} hue-${colour.hue}` : null].filter(Boolean).join(" ");
  const square = (half: number, round: number, className: string) => <rect className={className} x={at.x - half} y={at.y - half} width={2 * half} height={2 * half} rx={round} />;
  const diamond = (half: number, className: string) => <path className={className} d={`M${at.x} ${at.y - half}L${at.x + half} ${at.y}L${at.x} ${at.y + half}L${at.x - half} ${at.y}Z`} />;
  let shape;
  if (item.kind === "issue") shape = <>{square(side + SIZE.ring * px, 4 * px, "graph-ring")}{square(side, 2.5 * px, "graph-shape")}</>;
  else if (item.kind === "file") shape = <>{diamond(r * 1.25 + SIZE.ring * px, "graph-ring")}{diamond(r * 1.25, "graph-shape")}</>;
  // A note with no links is a plain ring and one not yet written a dotted ring, the dots set in
  // screen pixels by the style sheet (the stroke does not scale with the view).
  else shape = <><circle className="graph-ring" cx={at.x} cy={at.y} r={ring} /><circle className="graph-shape" cx={at.x} cy={at.y} r={r} /></>;
  return (
    <a
      href={item.href}
      className={classes}
      data-id={item.id}
      aria-label={item.name}
      draggable={false}
      onMouseEnter={() => onEnter(item.id)}
      onMouseLeave={() => onLeave(item.id)}
      onFocus={() => onEnter(item.id)}
      onClick={(e) => onOpen(item, e)}
      onKeyDown={(e) => onKey(item, e)}
    >
      <circle className="graph-hit" cx={at.x} cy={at.y} r={Math.max(ring, SIZE.hit * px)} />
      {shape}
    </a>
  );
});

const EdgeLine = memo(function EdgeLine({ a, b, hot, lit, style }: { a: Point; b: Point; hot: boolean; lit: boolean; style: EdgeStyle }) {
  const classes = ["graph-edge", style === "link" ? null : `is-${style}`, hot ? "is-hot" : null, lit ? "is-lit" : null].filter(Boolean).join(" ");
  return <line className={classes} x1={a.x} y1={a.y} x2={b.x} y2={b.y} />;
});

/** An arrowhead at the edge of the node a link points to. */
function arrowPath(from: Point, to: Point, gap: number, size: number): string | null {
  const ex = to.x - from.x, ey = to.y - from.y;
  const d = Math.hypot(ex, ey);
  if (d <= gap + size) return null;
  const ux = ex / d, uy = ey / d;
  const tx = to.x - ux * gap, ty = to.y - uy * gap;
  const bx = tx - ux * size, by = ty - uy * size, w = size * 0.55;
  return `M${tx} ${ty}L${bx - uy * w} ${by + ux * w}L${bx + uy * w} ${by - ux * w}Z`;
}

export interface GraphDrawingProps {
  path?: string[];
  centreOn?: { id: string };
  items: GraphItem[];
  pairs: ReadonlyArray<readonly [string, string]>;
  /** Each pair's kind, by `pairKey`, for the line's style. */
  kinds?: ReadonlyMap<string, LinkKind>;
  /** Each link's direction, for arrows. */
  directed?: ReadonlyArray<readonly [string, string]>;
  /** Nodes an insight or a cluster lights up; the rest step back until it is cleared. */
  highlight?: ReadonlySet<string> | null;
  /** A click on the empty canvas, or Escape there. */
  onBackground?: () => void;
  positions: ReadonlyMap<string, Point>;
  width: number;
  height: number;
  selected: string | null;
  hot: string | null;
  onSelect: (id: string) => void;
  onHot: (id: string | null) => void;
  onOpen: (item: GraphItem) => void;
  display?: DisplaySettings;
  colours?: ReadonlyMap<string, NodeColour>;
  /** True while the page's layout is still moving: Find keeps the found node centred until it stops. */
  settling?: boolean;
  /** While Animate plays, the nodes shown so far. */
  revealed?: ReadonlySet<string> | null;
  onGrab?: (id: string) => void;
  onDrag?: (id: string, at: Point) => void;
  onRelease?: (id: string) => void;
}

export function GraphDrawing({ items: allItems, pairs, kinds, directed, highlight, onBackground, positions, width, height, selected, hot, onSelect, onHot, onOpen, centreOn, path, display = DEFAULT_DISPLAY, colours, settling = false, revealed, onGrab, onDrag, onRelease }: GraphDrawingProps) {
  const svg = useRef<SVGSVGElement>(null);
  const [camera, setCameraState] = useState<Camera>(fit);
  /** The node Find asked for, kept centred while the layout settles, until the user moves the view. */
  const follow = useRef<string | null>(null);
  const setCamera = useCallback((next: Camera | ((c: Camera) => Camera)) => { follow.current = null; setCameraState(next); }, []);
  useEffect(() => { if (centreOn) follow.current = centreOn.id; }, [centreOn]);
  useEffect(() => {
    const id = follow.current;
    const at = id && positions.get(id);
    if (at) setCameraState(c => ({ ...c, x: at.x / width, y: at.y / height }));
    if (!settling) follow.current = null;
  }, [centreOn, positions, settling, width, height]);
  const items = useMemo(() => (revealed ? allItems.filter((i) => revealed.has(i.id)) : allItems), [allItems, revealed]);
  const gesture = useRef<{ id: number; x: number; y: number; node: string | null; moved: boolean } | null>(null);
  /** Set when a press became a drag, so the click that ends it does not open the node. */
  const dragged = useRef(false);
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
  }, [width, height, setCamera]);
  const pointer = useRef<string | null>(null);
  // How many drawing units one CSS pixel is, so shapes, strokes and labels keep their screen size.
  const [viewport, setViewport] = useState({ width: 0, height: 0 });
  const basePx = viewport.width && viewport.height ? Math.max(width / viewport.width, height / viewport.height) : 1;
  const px = basePx / camera.zoom;
  const spanX = (viewport.width ? viewport.width * basePx : width) / camera.zoom;
  const spanY = (viewport.height ? viewport.height * basePx : height) / camera.zoom;
  const view = { x: width * camera.x - spanX / 2, y: height * camera.y - spanY / 2, width: spanX, height: spanY };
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
  const byId = useMemo(() => new Map(items.map((i) => [i.id, i])), [items]);
  const route = useMemo(() => new Map(path?.map((id, i) => [id, i])), [path]);
  const hotItem = hot ? byId.get(hot) ?? null : null;
  const near = new Set(hotItem?.neighbours ?? []);
  // An insight's or a cluster's nodes, while the pointer is not on a node of its own.
  const lit = highlight && highlight.size && !hotItem ? highlight : null;
  const area = viewport.width * viewport.height;
  // From 1 down to 0.45: smaller shapes when many nodes share little screen space.
  const crowd = area > 0 ? Math.min(1, Math.max(0.45, Math.sqrt(area / Math.max(1, items.length)) / 44)) : 1;
  const radius = (item: GraphItem) => nodeRadius(item, display.nodeSize) * (item.kind === "tag" || item.kind === "missing" ? 0.8 : 1) * px * crowd;

  // Labels: the selected, focused and highlighted nodes always; the most linked ones once the
  // view is near the text fade threshold; the rest as it zooms in past it (Obsidian's text fade).
  const fadeAt = 1.5 * 2 ** display.textFade;
  const fade = (from: number) => clamp((camera.zoom - from * fadeAt) / (0.3 * fadeAt), 0, 1);
  const showAll = items.length <= ALL_LABELS_UP_TO;
  const labelBudget = Math.min(400, Math.max(8, Math.min(38, Math.floor(area / 12000))) * Math.max(1, camera.zoom * camera.zoom));
  const prominent = useMemo(() => new Set([...items].filter(item => !item.unlinked)
    .sort((a, b) => b.neighbours.length - a.neighbours.length).slice(0, Math.max(8, Math.min(38, Math.floor(area / 12000)))).map(item => item.id)), [items, area]);
  const labels = items.flatMap(item => {
    const at = positions.get(item.id);
    if (!at) return [];
    const strong = route.has(item.id) || item.id === hot || item.id === selected;
    const isNear = near.has(item.id) || !!lit?.has(item.id);
    const opacity = strong || isNear ? 1 : hotItem || lit ? 0 : fade(showAll || prominent.has(item.id) ? 0.35 : 0.7);
    if (opacity <= 0.02) return [];
    if (!strong && (at.x < view.x || at.x > view.x + view.width || at.y < view.y || at.y > view.y + view.height)) return [];
    const text = shortLabel(item);
    return [{ id: item.id, text, strong, near: isNear, opacity, links: item.neighbours.length, ...labelPosition(text, at, radius(item), px, width) }];
  }).sort((a, b) => Number(b.strong) - Number(a.strong) || Number(b.near) - Number(a.near) || b.opacity - a.opacity || b.links - a.links);
  const placed: typeof labels = [];
  for (const label of labels) {
    if (!label.strong && (placed.length >= labelBudget || placed.some(other =>
      Math.abs(label.cx - other.cx) < label.half + other.half && Math.abs(label.cy - other.cy) < label.size + 2 * px))) continue;
    placed.push(label);
  }

  // The handlers read the latest props through a ref, so they stay the same function and the
  // memoised nodes re-render only when their own state changes (500 nodes, Requirement 12.6).
  const latest = useRef({ selected, hot, positions, visible, onSelect, onHot, onOpen });
  latest.current = { selected, hot, positions, visible, onSelect, onHot, onOpen };
  const leaving = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(leaving.current), []);
  const enter = useCallback((id: string) => {
    window.clearTimeout(leaving.current);
    if (gesture.current?.moved) return;
    latest.current.onSelect(id); latest.current.onHot(id);
  }, []);
  // The pointer leaving a node for the empty canvas ends the highlight, so the drawing does not
  // stay grey until the pointer leaves it (DEC-135). The node stays selected, and a node with
  // keyboard focus keeps the highlight its focus gave it.
  const leave = useCallback((id: string) => {
    window.clearTimeout(leaving.current);
    leaving.current = window.setTimeout(() => {
      if (gesture.current || latest.current.hot !== id) return;
      latest.current.onHot(svg.current?.querySelector<SVGElement>(".graph-node:focus")?.dataset.id ?? null);
    }, LEAVE_MS);
  }, []);
  const open = useCallback((item: GraphItem, e: MouseEvent<Element>) => {
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    if (dragged.current) { dragged.current = false; return; }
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
  const pointAt = (e: PointerEvent<SVGSVGElement>): Point | null => {
    const matrix = svg.current?.getScreenCTM();
    if (!matrix) return null;
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(matrix.inverse());
    return { x: p.x, y: p.y };
  };

  const hotEdge = (a: string, b: string) => (route.size ? route.has(a) && route.has(b) && Math.abs(route.get(a)! - route.get(b)!) === 1 : hot === a || hot === b);
  return (
    <><div className="graph-viewport-tools" role="group" aria-label="Graph viewport">
      <button className="btn" type="button" aria-label="Zoom in" title="Zoom in" onClick={() => setCamera(c => zoomAt(c, 1.25))} disabled={camera.zoom >= 8}><Icon name="plus" /></button>
      <output aria-label="Graph zoom">{Math.round(camera.zoom * 100)}%</output>
      <button className="btn" type="button" aria-label="Zoom out" title="Zoom out" onClick={() => setCamera(c => zoomAt(c, 0.8))} disabled={camera.zoom <= 0.5}><Icon name="minus" /></button>
      <button className="btn graph-fit" type="button" aria-label="Fit graph" title="Fit graph" onClick={() => setCamera(fit)}><Icon name="fit" /></button>
      <button className="btn" type="button" aria-label="Centre selected" title="Centre selected" disabled={!selected || !visible.has(selected)} onClick={() => centre(selected)}><Icon name="target" /></button>
    </div><svg
      ref={svg}
      className={["graph-svg", hotItem ? "is-focusing" : lit ? "is-lighting" : null, gesture.current?.moved && gesture.current.node ? "is-dragging" : null].filter(Boolean).join(" ")}
      style={{ ["--graph-link-width" as string]: `${display.linkThickness}px` }}
      data-no-tip=""
      tabIndex={0}
      viewBox={`${view.x} ${view.y} ${view.width} ${view.height}`}
      onKeyDown={e => {
        if (e.target !== e.currentTarget) return;
        const step = 0.1 / camera.zoom;
        if (e.key === "Home") setCamera(fit);
        else if (e.key === "+" || e.key === "=") setCamera(c => zoomAt(c, 1.25));
        else if (e.key === "-") setCamera(c => zoomAt(c, 0.8));
        else if (ARROWS[e.key]) setCamera(c => pan(c, e.key === "ArrowRight" ? step : e.key === "ArrowLeft" ? -step : 0, e.key === "ArrowDown" ? step : e.key === "ArrowUp" ? -step : 0));
        else if (e.key === "Escape" && highlight?.size && onBackground) onBackground();
        else return;
        e.preventDefault();
      }}
      onPointerDown={e => {
        pointer.current = e.pointerType;
        if (e.button !== 0 || !e.isPrimary) return;
        const node = (e.target as Element).closest<SVGAElement>("a.graph-node")?.dataset.id ?? null;
        gesture.current = { id: e.pointerId, x: e.clientX, y: e.clientY, node, moved: false };
        dragged.current = false;
        // The background pans at once; a node waits to see whether the press is a click or a drag.
        if (!node) e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={e => {
        const g = gesture.current;
        if (!g || g.id !== e.pointerId) return;
        if (g.node) {
          if (!g.moved) {
            if (Math.hypot(e.clientX - g.x, e.clientY - g.y) < DRAG_START || !onGrab) return;
            g.moved = true;
            dragged.current = true;
            e.currentTarget.setPointerCapture(e.pointerId);
            onGrab(g.node);
          }
          const at = pointAt(e);
          if (at) onDrag?.(g.node, at);
          return;
        }
        const dx = (g.x - e.clientX) * px / width, dy = (g.y - e.clientY) * px / height;
        gesture.current = { ...g, x: e.clientX, y: e.clientY, moved: true };
        setCamera(c => pan(c, dx, dy));
      }}
      onPointerUp={e => {
        const g = gesture.current;
        if (!g || g.id !== e.pointerId) return;
        gesture.current = null;
        if (g.node && g.moved) onRelease?.(g.node);
        // A click on the empty canvas puts out what an insight or a cluster lit.
        if (!g.node && !g.moved) onBackground?.();
      }}
      onLostPointerCapture={e => {
        const g = gesture.current;
        if (g && g.id === e.pointerId) { gesture.current = null; if (g.node && g.moved) onRelease?.(g.node); }
      }}
      role="group"
      aria-label="Notes and issues, joined by their links"
      aria-describedby="graph-keys"
      onMouseLeave={() => { if (!gesture.current) onHot(null); }}
      onBlur={(e) => { if (!svg.current?.contains(e.relatedTarget as Node | null)) onHot(null); }}
    >
      <g className="graph-edges" aria-hidden="true">
        {pairs.map(([a, b]) => {
          const pa = positions.get(a), pb = positions.get(b);
          if (!pa || !pb || !visible.has(a) || !visible.has(b)) return null;
          const key = pairKey(a, b);
          return <EdgeLine key={key} a={pa} b={pb} hot={hotEdge(a, b)} lit={!!lit && lit.has(a) && lit.has(b)} style={edgeStyle(kinds?.get(key))} />;
        })}
      </g>
      {display.arrows && directed ? (
        <g className="graph-arrows" aria-hidden="true">
          {directed.map(([from, to]) => {
            const pa = positions.get(from), pb = positions.get(to);
            if (!pa || !pb || !visible.has(from) || !visible.has(to)) return null;
            const toItem = byId.get(to);
            const d = arrowPath(pa, pb, (toItem ? radius(toItem) : 0) + 1.5 * px, SIZE.arrow * Math.sqrt(display.linkThickness) * px);
            return d ? <path key={`${from}\u0000${to}`} className={hotEdge(from, to) ? "graph-arrow is-hot" : "graph-arrow"} d={d} /> : null;
          })}
        </g>
      ) : null}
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
              r={radius(item)}
              px={px}
              state={state}
              selected={item.id === selected}
              lit={!!lit?.has(item.id)}
              colour={colours?.get(item.id) ?? null}
              onEnter={enter}
              onLeave={leave}
              onOpen={open}
              onKey={key}
            />
          );
        })}
      </g>
      {/* Labels above every node, so a neighbour drawn later cannot cover them. */}
      <g className="graph-labels" aria-hidden="true">
        {placed.map(label => <text key={label.id} x={label.x} y={label.y} textAnchor={label.anchor} fontSize={label.size} strokeWidth={2.5 * px} opacity={label.strong || label.near ? undefined : Math.round(label.opacity * 100) / 100}
          className={label.strong ? "graph-label is-strong" : label.near ? "graph-label is-near" : "graph-label"}>{label.text}</text>)}
      </g>
    </svg></>
  );
}
