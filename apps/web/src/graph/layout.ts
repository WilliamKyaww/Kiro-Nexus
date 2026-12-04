// A deterministic force-directed layout for the graph (wireframe features, Requirement 12.6;
// design, "Stream D"), run as a simulation the page can step once per frame (after Obsidian's
// live graph). No dependency. Since DEC-135 (Will, 4 December 2026: "why our graph looks ugly
// compared to Manuscript's") it is a velocity simulation in an open plane, as d3-force and
// Obsidian's graph are, instead of Fruchterman and Reingold's inside the box:
// - starting places on a sunflower spiral, each node's turn fixed by a hash of its id, so the same
//   workspace gives the same drawing;
// - every node pushes the others near it away, computed by Barnes and Hut's quadtree so 500 nodes
//   stay fast, a well-linked node a little harder, so hubs and their clusters keep apart; the push
//   reaches three link lengths (DEC-136), so a large part of the graph does not push a small one
//   far off;
// - a spring along each link with a rest length, weaker between well-linked nodes, moving the
//   less linked end more, so a hub's notes gather round it in a disc rather than a ring;
// - with the page's clusters, a gentle pull of each member towards its cluster's middle, so each
//   colour has a place of its own;
// - a strong pull to the middle, the same every way, so the drawing is one round ball, as
//   Manuscript's is (Will, 4 December 2026: "make the graph more circular", DEC-136);
// - four forces the user can tune: centre, repel, link strength and link distance;
// - a fixed number of iterations as the heat falls to nothing, with each speed damped;
// - the result fitted to the box: centred, and scaled to fill the space inside the padding.
// Nodes and edges are put in a fixed order first, so the input's order does not matter either.
// The page can also start from earlier positions (a warm start), pin a node being dragged and
// heat the simulation again.

export interface Point { x: number; y: number }
export interface Forces {
  /** The pull towards the middle, 0 to 1. */
  centre: number;
  /** How hard nodes push each other apart, 0 to 20. */
  repel: number;
  /** How hard a link pulls its ends together, 0 to 1. */
  link: number;
  /** How long a link would like to be, 30 to 500. */
  distance: number;
}
export const DEFAULT_FORCES: Forces = { centre: 0.5, repel: 10, link: 1, distance: 250 };

export interface LayoutOptions {
  width?: number;
  height?: number;
  /** Space kept clear inside each side of the box, for node shapes and labels. */
  padding?: number;
  iterations?: number;
  forces?: Forces;
}
export interface SimulationOptions extends LayoutOptions {
  /** Earlier positions, in the simulation's own plane (`Simulation.raw()`), to start from. */
  from?: ReadonlyMap<string, Point>;
  /** How hot a warm start begins, from 0 (still) to 1 (a full layout). */
  heat?: number;
  /** Nodes held still throughout, at points of the drawing's box (the local graph's note). */
  pinned?: ReadonlyMap<string, Point>;
  /** Each node's cluster: the members of one are drawn together. Nodes not in it belong to none. */
  groups?: ReadonlyMap<string, number>;
}
export interface Layout { width: number; height: number; positions: Map<string, Point> }

/** `fit` is the most a drawing is enlarged to fill its box, so two linked notes are not drawn at its far sides. */
export const LAYOUT_DEFAULTS = { padding: 48, iterations: 300, ratio: 1.63, minWidth: 880, areaPerNode: 6000, fit: 6 } as const;

/**
 * The plane's own units, at the default forces: a link's rest length, a node's push, how much more
 * a well-linked node pushes (by its links plus one, to this power), how far the push reaches (in
 * rest lengths), the pull to the middle, the pull to a cluster's middle, the share of its speed a
 * node loses each step, and Barnes and Hut's θ. A short reach and a strong, even pull to the middle
 * draw the graph as one round ball, as Manuscript's is (DEC-136): a separate part settles against
 * the rest instead of being pushed away by all of it.
 */
export const PLANE = { distance: 30, charge: 45, chargeByLinks: 0.5, reach: 3, centre: 0.7, cluster: 0.15, damping: 0.4, theta: 0.9 } as const;

/** A landscape box that grows with the number of nodes: 880 × 540 up to about 30 nodes. */
export function layoutSize(nodes: number): { width: number; height: number } {
  const { ratio, minWidth, areaPerNode } = LAYOUT_DEFAULTS;
  const width = Math.max(minWidth, Math.round(Math.sqrt(nodes * areaPerNode * ratio)));
  return { width, height: Math.round(width / ratio) };
}

/** FNV-1a, 32 bits. */
function hash(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}
/** mulberry32: a small seeded generator, the same sequence on every engine. */
function random(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const clamp = (v: number, low: number, high: number) => Math.min(high, Math.max(low, v));
/** A small fixed nudge for two points on one spot, so they part the same way every time. */
const nudge = (a: number, b: number): [number, number] => [1e-3 * ((((a * 31 + b * 17) % 13) - 6) || 1), 1e-3 * ((((a * 7 + b * 29) % 11) - 5) || 1)];

/**
 * Barnes and Hut's quadtree, built afresh each step: every cell knows the total push of the nodes
 * inside it and where that push is centred, so a far cell acts as one node.
 */
class QuadTree {
  readonly x0: number[] = [];
  readonly y0: number[] = [];
  readonly size: number[] = [];
  /** Four children per cell, -1 where there is none. */
  readonly kids: number[] = [];
  /** The one node a leaf holds, or -1. */
  readonly node: number[] = [];
  /** Nodes on the very spot of a leaf's node, after the tree is as deep as it goes. */
  readonly extra = new Map<number, number[]>();
  readonly charge: number[] = [];
  readonly cx: number[] = [];
  readonly cy: number[] = [];

  constructor(private readonly x: Float64Array, private readonly y: Float64Array, private readonly push: Float64Array) {
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (let i = 0; i < x.length; i++) {
      minX = Math.min(minX, x[i]!); maxX = Math.max(maxX, x[i]!);
      minY = Math.min(minY, y[i]!); maxY = Math.max(maxY, y[i]!);
    }
    this.cell(minX, minY, Math.max(maxX - minX, maxY - minY, 1) * 1.0001);
    for (let i = 0; i < x.length; i++) this.insert(i);
    this.total(0);
  }

  isLeaf(c: number): boolean { return this.kids[4 * c] === -1 && this.kids[4 * c + 1] === -1 && this.kids[4 * c + 2] === -1 && this.kids[4 * c + 3] === -1; }

  private cell(x0: number, y0: number, size: number): number {
    this.x0.push(x0); this.y0.push(y0); this.size.push(size);
    this.kids.push(-1, -1, -1, -1); this.node.push(-1);
    this.charge.push(0); this.cx.push(0); this.cy.push(0);
    return this.size.length - 1;
  }

  /** The child of `c` that the point lies in, made if need be. */
  private child(c: number, i: number): number {
    const half = this.size[c]! / 2;
    const right = this.x[i]! >= this.x0[c]! + half ? 1 : 0, below = this.y[i]! >= this.y0[c]! + half ? 1 : 0;
    const k = 4 * c + 2 * below + right;
    if (this.kids[k] === -1) this.kids[k] = this.cell(this.x0[c]! + right * half, this.y0[c]! + below * half, half);
    return this.kids[k]!;
  }

  private insert(i: number): void {
    let c = 0;
    for (let depth = 0; ; depth++) {
      if (this.isLeaf(c)) {
        const held = this.node[c]!;
        if (held === -1) { this.node[c] = i; return; }
        if (depth > 48) { this.extra.set(c, [...(this.extra.get(c) ?? []), i]); return; }
        this.node[c] = -1;
        this.node[this.child(c, held)] = held;
      }
      c = this.child(c, i);
    }
  }

  private total(c: number): void {
    let q = 0, sx = 0, sy = 0;
    for (const i of [this.node[c]!, ...(this.extra.get(c) ?? [])]) {
      if (i < 0) continue;
      q += this.push[i]!; sx += this.push[i]! * this.x[i]!; sy += this.push[i]! * this.y[i]!;
    }
    for (let k = 0; k < 4; k++) {
      const kid = this.kids[4 * c + k]!;
      if (kid < 0) continue;
      this.total(kid);
      q += this.charge[kid]!; sx += this.charge[kid]! * this.cx[kid]!; sy += this.charge[kid]! * this.cy[kid]!;
    }
    this.charge[c] = q;
    this.cx[c] = q ? sx / q : this.x0[c]!;
    this.cy[c] = q ? sy / q : this.y0[c]!;
  }
}

export class Simulation {
  readonly width: number;
  readonly height: number;
  readonly ids: readonly string[];
  private readonly index: Map<string, number>;
  private readonly x: Float64Array;
  private readonly y: Float64Array;
  private readonly vx: Float64Array;
  private readonly vy: Float64Array;
  /** Each node's number of links. */
  private readonly degree: Float64Array;
  private readonly links: ReadonlyArray<readonly [number, number]>;
  /** Each cluster of two or more, as node indices, largest first. */
  private readonly clusters: ReadonlyArray<readonly number[]>;
  private readonly box: { left: number; right: number; top: number; bottom: number; cx: number; cy: number };
  private readonly iterations: number;
  private forces: Forces;
  private step = 0;
  private readonly pinned = new Set<number>();
  /** The display transform, kept still while the user drags so the drawing does not rescale. */
  private frozen: { scale: number; mx: number; my: number } | null = null;

  constructor(ids: readonly string[], edges: ReadonlyArray<readonly [string, string]>, options: SimulationOptions = {}) {
    const order = [...new Set(ids)].sort();
    const n = order.length;
    const size = layoutSize(n);
    this.width = options.width ?? size.width;
    this.height = options.height ?? size.height;
    const pad = Math.min(options.padding ?? LAYOUT_DEFAULTS.padding, this.width / 4, this.height / 4);
    this.box = { left: pad, right: this.width - pad, top: pad, bottom: this.height - pad, cx: this.width / 2, cy: this.height / 2 };
    this.iterations = options.iterations ?? LAYOUT_DEFAULTS.iterations;
    this.forces = options.forces ?? DEFAULT_FORCES;
    this.ids = order;
    this.index = new Map(order.map((id, i) => [id, i]));
    this.x = new Float64Array(n);
    this.y = new Float64Array(n);
    this.vx = new Float64Array(n);
    this.vy = new Float64Array(n);
    // Each undirected pair once, self-links and unknown ids dropped, in a fixed order.
    const pairs = new Set<number>();
    for (const [a, b] of edges) {
      const i = this.index.get(a), j = this.index.get(b);
      if (i === undefined || j === undefined || i === j) continue;
      pairs.add(Math.min(i, j) * n + Math.max(i, j));
    }
    this.links = [...pairs].sort((p, q) => p - q).map((p) => [Math.floor(p / n), p % n] as const);
    this.degree = new Float64Array(n);
    for (const [i, j] of this.links) { this.degree[i] = this.degree[i]! + 1; this.degree[j] = this.degree[j]! + 1; }
    // Clusters by their members, whatever numbers the caller gave them.
    const byCluster = new Map<number, number[]>();
    order.forEach((id, i) => {
      const c = options.groups?.get(id);
      if (c === undefined) return;
      if (!byCluster.has(c)) byCluster.set(c, []);
      byCluster.get(c)!.push(i);
    });
    this.clusters = [...byCluster.values()].filter((m) => m.length > 1).sort((a, b) => b.length - a.length || a[0]! - b[0]!);

    // Starting places on a sunflower spiral, as d3-force's are, in an order fixed by the ids' hashes.
    const spiral = [...order.keys()].sort((a, b) => hash(order[a]!) - hash(order[b]!) || a - b);
    spiral.forEach((i, turn) => {
      const r = 10 * Math.sqrt(0.5 + turn), angle = turn * Math.PI * (3 - Math.sqrt(5));
      this.x[i] = r * Math.cos(angle);
      this.y[i] = r * Math.sin(angle);
    });
    const from = options.from;
    const placed = new Array<boolean>(n).fill(false);
    order.forEach((id, i) => {
      const p = from?.get(id);
      if (p && Number.isFinite(p.x) && Number.isFinite(p.y)) { this.x[i] = p.x; this.y[i] = p.y; placed[i] = true; }
    });
    if (placed.some(Boolean)) {
      // A node new to a warm start begins beside a neighbour that was already placed.
      for (const [i, j] of this.links) {
        const [fresh, known] = placed[i] && !placed[j] ? [j, i] : placed[j] && !placed[i] ? [i, j] : [-1, -1];
        if (fresh < 0) continue;
        const next = random(hash(order[fresh]!));
        this.x[fresh] = this.x[known]! + (next() - 0.5) * PLANE.distance;
        this.y[fresh] = this.y[known]! + (next() - 0.5) * PLANE.distance;
        placed[fresh] = true;
      }
      this.heat(options.heat ?? 0.4);
    }
    // A point of the box, taken as the plane's middle at its own scale.
    for (const [id, p] of options.pinned ?? []) {
      const i = this.index.get(id);
      if (i === undefined) continue;
      this.x[i] = p.x - this.box.cx;
      this.y[i] = p.y - this.box.cy;
      this.pinned.add(i);
    }
  }

  get size(): number { return this.ids.length; }
  /** True once the simulation has cooled. */
  get done(): boolean { return this.step >= this.iterations; }

  /** Heat the simulation again: 1 is a full layout, 0.1 a gentle settle. */
  heat(level: number): void {
    this.step = Math.min(this.step, Math.round(this.iterations * (1 - clamp(level, 0, 1))));
  }

  setForces(forces: Forces): void { this.forces = forces; }

  /** One iteration. Returns false once the simulation has cooled. */
  tick(): boolean {
    const n = this.ids.length;
    if (this.done) return false;
    if (n < 2) { this.step = this.iterations; return false; }
    const { x, y, vx, vy, degree } = this;
    const f = this.forces;
    // The heat, from 1 down to nothing: every force is scaled by it.
    const alpha = 1 - this.step / this.iterations;

    // Links: each pulls its ends towards its rest length. Between well-linked nodes it is weaker,
    // and the end with fewer links moves more (d3-force's link strength and bias).
    const rest = PLANE.distance * (f.distance / DEFAULT_FORCES.distance);
    if (f.link > 0) {
      for (const [i, j] of this.links) {
        let ex = x[j]! + vx[j]! - x[i]! - vx[i]!, ey = y[j]! + vy[j]! - y[i]! - vy[i]!;
        let d = Math.sqrt(ex * ex + ey * ey);
        if (d < 1e-9) { [ex, ey] = nudge(i, j); d = Math.sqrt(ex * ex + ey * ey); }
        const pull = ((d - rest) / d) * alpha * f.link / Math.min(degree[i]!, degree[j]!);
        ex *= pull; ey *= pull;
        const share = degree[i]! / (degree[i]! + degree[j]!);
        vx[j] = vx[j]! - ex * share; vy[j] = vy[j]! - ey * share;
        vx[i] = vx[i]! + ex * (1 - share); vy[i] = vy[i]! + ey * (1 - share);
      }
    }

    // Every pair pushes apart, by the quadtree: a cell far enough away (its size over its distance
    // under θ) pushes as one node.
    const strength = PLANE.charge * (f.repel / DEFAULT_FORCES.repel);
    if (strength > 0) {
      const push = new Float64Array(n);
      for (let i = 0; i < n; i++) push[i] = strength * (1 + degree[i]!) ** PLANE.chargeByLinks;
      const tree = new QuadTree(x, y, push);
      const theta2 = PLANE.theta * PLANE.theta;
      const reach2 = (PLANE.reach * rest) ** 2;
      const stack: number[] = [];
      for (let i = 0; i < n; i++) {
        if (this.pinned.has(i)) continue;
        stack.length = 0;
        stack.push(0);
        while (stack.length) {
          const c = stack.pop()!;
          let q = tree.charge[c]!;
          if (!q) continue;
          const leaf = tree.isLeaf(c);
          let ex = tree.cx[c]! - x[i]!, ey = tree.cy[c]! - y[i]!;
          let d2 = ex * ex + ey * ey;
          const w = tree.size[c]!;
          if (!leaf && (w * w) / theta2 >= d2) {
            for (let k = 0; k < 4; k++) { const kid = tree.kids[4 * c + k]!; if (kid >= 0) stack.push(kid); }
            continue;
          }
          // Beyond the reach nothing pushes (d3-force's distanceMax).
          if (d2 > reach2) continue;
          if (leaf && (tree.node[c] === i || tree.extra.get(c)?.includes(i))) {
            // A leaf holding this node: only the others on its spot push it.
            q -= push[i]!;
            if (q <= 1e-12) continue;
            [ex, ey] = nudge(i, c);
            d2 = ex * ex + ey * ey;
          }
          if (d2 < 1e-12) { [ex, ey] = nudge(i, c); d2 = ex * ex + ey * ey; }
          // Closer than one unit, the push stops growing as fast (d3-force's distanceMin).
          if (d2 < 1) d2 = Math.sqrt(d2);
          const k = (q * alpha) / d2;
          vx[i] = vx[i]! - ex * k;
          vy[i] = vy[i]! - ey * k;
        }
      }
    }

    // The pull to the middle, the same every way, so the drawing is round (DEC-136).
    const centre = PLANE.centre * (f.centre / DEFAULT_FORCES.centre) * alpha;
    for (let i = 0; i < n; i++) {
      vx[i] = vx[i]! - x[i]! * centre;
      vy[i] = vy[i]! - y[i]! * centre;
    }

    // Each cluster's members drawn a little towards its middle.
    for (const members of this.clusters) {
      let mx = 0, my = 0;
      for (const i of members) { mx += x[i]!; my += y[i]!; }
      mx /= members.length; my /= members.length;
      const pull = PLANE.cluster * alpha;
      for (const i of members) { vx[i] = vx[i]! + (mx - x[i]!) * pull; vy[i] = vy[i]! + (my - y[i]!) * pull; }
    }

    // Move, losing part of each speed. A pinned node stays where it is.
    for (let i = 0; i < n; i++) {
      if (this.pinned.has(i)) { vx[i] = 0; vy[i] = 0; continue; }
      vx[i] = vx[i]! * (1 - PLANE.damping);
      vy[i] = vy[i]! * (1 - PLANE.damping);
      x[i] = x[i]! + vx[i]!;
      y[i] = y[i]! + vy[i]!;
    }
    this.step++;
    return !this.done;
  }

  /** Runs until cooled. */
  settle(): this { while (this.tick()); return this; }

  /** Runs until at most `level` of the heat is left (1 a full layout, 0 cooled). */
  coolTo(level: number): this {
    const until = Math.round(this.iterations * (1 - clamp(level, 0, 1)));
    while (this.step < until && this.tick());
    return this;
  }

  /** Positions in the simulation's own plane, for a warm start. */
  raw(): Map<string, Point> {
    return new Map(this.ids.map((id, i) => [id, { x: this.x[i]!, y: this.y[i]! }]));
  }

  /** Centre the drawing in the box and scale it to fill the space inside the padding, enlarging it at most `fit` times. */
  private transform(): { scale: number; mx: number; my: number } {
    if (this.frozen) return this.frozen;
    const { left, right, top, bottom } = this.box;
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (let i = 0; i < this.ids.length; i++) {
      minX = Math.min(minX, this.x[i]!); maxX = Math.max(maxX, this.x[i]!);
      minY = Math.min(minY, this.y[i]!); maxY = Math.max(maxY, this.y[i]!);
    }
    if (!this.ids.length) return { scale: 1, mx: 0, my: 0 };
    const fx = maxX - minX > 1e-6 ? (right - left) / (maxX - minX) : Infinity;
    const fy = maxY - minY > 1e-6 ? (bottom - top) / (maxY - minY) : Infinity;
    return { scale: Math.min(LAYOUT_DEFAULTS.fit, fx, fy), mx: (minX + maxX) / 2, my: (minY + maxY) / 2 };
  }

  /** Where each node is drawn, inside the box and its padding, to a tenth of a unit. */
  positions(): Map<string, Point> {
    const { left, right, top, bottom, cx, cy } = this.box;
    const { scale, mx, my } = this.transform();
    const round = (v: number, low: number, high: number) => Math.min(high, Math.max(low, Math.round(v * 10) / 10));
    return new Map(this.ids.map((id, i) => [id, { x: round(cx + (this.x[i]! - mx) * scale, left, right), y: round(cy + (this.y[i]! - my) * scale, top, bottom) }]));
  }

  /** Keep the current display transform while the user drags, so the rest of the drawing stays put. */
  freeze(): void { this.frozen = this.transform(); }
  thaw(): void { this.frozen = null; }

  /** Hold a node at a point of the drawing (for a drag) and let the others respond. */
  pin(id: string, at: Point): void {
    const i = this.index.get(id);
    if (i === undefined) return;
    if (!this.frozen) this.freeze();
    const { cx, cy } = this.box;
    const { scale, mx, my } = this.frozen!;
    this.x[i] = mx + (at.x - cx) / scale;
    this.y[i] = my + (at.y - cy) / scale;
    this.vx[i] = 0;
    this.vy[i] = 0;
    this.pinned.add(i);
  }

  /** Hold a node still where it is now (a node the user dropped, kept in a new layout). */
  hold(id: string): void {
    const i = this.index.get(id);
    if (i === undefined) return;
    this.vx[i] = 0;
    this.vy[i] = 0;
    this.pinned.add(i);
  }

  unpin(id: string): void {
    const i = this.index.get(id);
    if (i !== undefined) this.pinned.delete(i);
  }
}

export function layoutGraph(ids: readonly string[], edges: ReadonlyArray<readonly [string, string]>, options: LayoutOptions = {}): Layout {
  const simulation = new Simulation(ids, edges, options).settle();
  return { width: simulation.width, height: simulation.height, positions: simulation.positions() };
}
