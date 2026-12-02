// The graph's live layout (after Obsidian's graph view): the simulation settles on screen, a few
// steps a frame, restarts warm when the graph or the forces change, follows a dragged node (which
// then stays where it is dropped) and can replay the drawing being built. With reduced motion, or for a large graph, a layout the
// page starts settles at once instead; a drag still moves the nodes it pulls.
import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from "react";
import { type Forces, layoutSize, type Point, Simulation } from "./layout";

/** Above this many nodes a layout settles at once, as before, to keep the page quick. */
export const ANIMATE_UP_TO = 300;
/** Steps a frame: a full layout (300 steps) takes about 1.2 seconds. */
const STEPS_PER_FRAME = 4;
/** Frames over which Animate plays: about 2.5 seconds, longer for a larger graph, at most 8. */
const revealFrames = (nodes: number) => Math.min(480, Math.max(150, nodes * 4));

export interface LiveLayout {
  positions: ReadonlyMap<string, Point>;
  width: number;
  height: number;
  /** True while a layout started by the page (not by a drag) is still moving. */
  settling: boolean;
  /** While Animate plays, the nodes shown so far; otherwise null. */
  revealed: ReadonlySet<string> | null;
  grab: (id: string) => void;
  drag: (id: string, at: Point) => void;
  release: (id: string) => void;
  /**
   * Animate: build the drawing again from scratch, node by node, in the order the notes and
   * issues were made when `created` gives their times (by node id).
   */
  replay: (created?: Readonly<Record<string, string>>) => void;
}

export function useReducedMotion(): boolean {
  const query = () => (typeof window !== "undefined" ? window.matchMedia?.("(prefers-reduced-motion: reduce)") : undefined);
  const [reduced, setReduced] = useState(() => query()?.matches === true);
  useEffect(() => {
    const q = query();
    if (!q) return;
    const change = () => setReduced(q.matches);
    q.addEventListener("change", change);
    return () => q.removeEventListener("change", change);
  }, []);
  return reduced;
}

/** The order Animate reveals nodes in: outward from the most linked node of each cluster. */
export function revealOrder(ids: readonly string[], pairs: ReadonlyArray<readonly [string, string]>): string[] {
  const links = new Map<string, string[]>(ids.map((id) => [id, []]));
  for (const [a, b] of pairs) { links.get(a)?.push(b); links.get(b)?.push(a); }
  const byLinks = [...ids].sort((a, b) => links.get(b)!.length - links.get(a)!.length || (a < b ? -1 : 1));
  const seen = new Set<string>(), order: string[] = [];
  for (const start of byLinks) {
    if (seen.has(start)) continue;
    seen.add(start);
    for (let i = order.push(start) - 1; i < order.length; i++) {
      for (const next of links.get(order[i]!)!) if (!seen.has(next)) { seen.add(next); order.push(next); }
    }
  }
  return order;
}

/**
 * The order Animate reveals nodes in when it knows when each note and issue was made (after
 * Obsidian's time-lapse): oldest first, ties in revealOrder's order. A node with no time (a tag,
 * an attachment, a note not yet written) appears with the first node it is linked to, and one
 * linked to nothing timed appears at the end.
 */
export function creationOrder(ids: readonly string[], pairs: ReadonlyArray<readonly [string, string]>, created: Readonly<Record<string, string>>): string[] {
  const base = revealOrder(ids, pairs);
  const rank = new Map(base.map((id, i) => [id, i]));
  const time = (id: string) => { const t = created[id] ? Date.parse(created[id]!) : NaN; return Number.isNaN(t) ? null : t; };
  const timed = base.filter((id) => time(id) !== null).sort((a, b) => time(a)! - time(b)! || rank.get(a)! - rank.get(b)!);
  if (timed.length === 0) return base;
  const links = new Map<string, string[]>(ids.map((id) => [id, []]));
  for (const [a, b] of pairs) { links.get(a)?.push(b); links.get(b)?.push(a); }
  const seen = new Set<string>(), order: string[] = [];
  for (const id of timed) {
    seen.add(id); order.push(id);
    const untimed = (links.get(id) ?? []).filter((n) => !seen.has(n) && time(n) === null).sort((a, b) => rank.get(a)! - rank.get(b)!);
    for (const n of untimed) { seen.add(n); order.push(n); }
  }
  for (const id of base) if (!seen.has(id)) order.push(id);
  return order;
}

export function useSimulation(ids: readonly string[], pairs: ReadonlyArray<readonly [string, string]>, forces: Forces, options: { animate: boolean }): LiveLayout {
  const animate = options.animate && ids.length <= ANIMATE_UP_TO;
  const [, render] = useReducer((n: number) => n + 1, 0);
  const signature = useMemo(() => `${ids.join("\n")}\u0001${pairs.map(([a, b]) => `${a}\u0000${b}`).join("\n")}`, [ids, pairs]);
  const forcesRef = useRef(forces);
  forcesRef.current = forces;
  /** The simulation on screen: the one for this graph, or Animate's replay of it. */
  const live = useRef<Simulation | null>(null);
  const auto = useRef(true);
  const dragging = useRef<string | null>(null);
  /** Nodes the user has dropped: they stay where they were put until the forces change or Animate runs. */
  const held = useRef(new Set<string>());
  const reveal = useRef<{ order: string[]; frame: number; frames: number } | null>(null);
  const frame = useRef<number | null>(null);
  /** Bumped whenever a node may have moved, so the drawing reads new positions only then. */
  const version = useRef(0);
  const cached = useRef<{ s: Simulation | null; v: number; positions: Map<string, Point> }>({ s: null, v: -1, positions: new Map() });

  // A new graph: start warm from the last drawing where there was one, otherwise from scratch.
  const made = useMemo(() => {
    const last = live.current;
    let from: Map<string, Point> | undefined;
    if (last) {
      const size = layoutSize(new Set(ids).size);
      const sx = size.width / last.width, sy = size.height / last.height;
      from = new Map([...last.raw()].map(([id, p]) => [id, { x: p.x * sx, y: p.y * sy }]));
    }
    // A dropped node still in the graph stays put in the new layout too.
    const pinned = new Map([...held.current].flatMap((id) => (from?.has(id) ? [[id, from.get(id)!] as const] : [])));
    held.current = new Set(pinned.keys());
    const s = new Simulation(ids, pairs, { forces: forcesRef.current, from, heat: 0.5, pinned });
    if (!animate) s.settle();
    live.current = s;
    auto.current = true;
    reveal.current = null;
    return s;
    // The signature stands for the ids and pairs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature]);

  const run = useCallback(() => {
    if (frame.current !== null) return;
    const step = () => {
      const s = live.current!;
      if (dragging.current) s.heat(0.12);
      const steps = s.size > ANIMATE_UP_TO ? 1 : reveal.current ? 2 : STEPS_PER_FRAME;
      for (let i = 0; i < steps && s.tick(); i++);
      if (reveal.current && ++reveal.current.frame >= reveal.current.frames) reveal.current = null;
      version.current++;
      render();
      frame.current = !s.done || dragging.current || reveal.current ? requestAnimationFrame(step) : null;
    };
    frame.current = requestAnimationFrame(step);
  }, []);
  useEffect(() => { if (!made.done) run(); }, [made, run]);
  useEffect(() => () => { if (frame.current !== null) cancelAnimationFrame(frame.current); frame.current = null; }, []);

  // New forces: the drawing re-forms from where it is, as Obsidian's does while a slider moves.
  const forceKey = `${forces.centre}|${forces.repel}|${forces.link}|${forces.distance}`;
  const appliedForces = useRef(forceKey);
  useEffect(() => {
    if (appliedForces.current === forceKey) return;
    appliedForces.current = forceKey;
    const s = live.current!;
    s.setForces(forcesRef.current);
    for (const id of held.current) s.unpin(id);
    held.current.clear();
    s.thaw();
    s.heat(0.6);
    auto.current = true;
    if (animate) run(); else { s.settle(); version.current++; render(); }
  }, [forceKey, animate, run]);

  const grab = useCallback((id: string) => {
    dragging.current = id;
    auto.current = false;
    live.current!.freeze();
    run();
  }, [run]);
  const drag = useCallback((id: string, at: Point) => {
    if (dragging.current === id) live.current!.pin(id, at);
  }, []);
  const release = useCallback((id: string) => {
    if (dragging.current !== id) return;
    dragging.current = null;
    // The node stays where it was dropped (the page says "Drag a node to move it"); the nodes
    // it pulled settle round it.
    held.current.add(id);
    const s = live.current!;
    s.heat(0.15);
    if (!animate) { s.settle(); version.current++; render(); }
  }, [animate]);
  const replay = useCallback((created?: Readonly<Record<string, string>>) => {
    const s = new Simulation(ids, pairs, { forces: forcesRef.current });
    live.current = s;
    held.current.clear();
    const order = created ? creationOrder(s.ids, pairs, created) : revealOrder(s.ids, pairs);
    reveal.current = { order, frame: 0, frames: revealFrames(order.length) };
    auto.current = true;
    render();
    run();
  }, [ids, pairs, run]);

  const s = live.current!;
  if (cached.current.s !== s || cached.current.v !== version.current) cached.current = { s, v: version.current, positions: s.positions() };
  let revealed: Set<string> | null = null;
  if (reveal.current) {
    const { order, frame: at, frames } = reveal.current;
    revealed = new Set(order.slice(0, Math.max(1, Math.ceil(order.length * Math.min(1, (at + 1) / (frames * 0.8))))));
  }
  return { positions: cached.current.positions, width: s.width, height: s.height, settling: auto.current && !s.done, revealed, grab, drag, release, replay };
}
