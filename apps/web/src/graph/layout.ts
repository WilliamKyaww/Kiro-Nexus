// A deterministic force-directed layout for the graph (wireframe features, Requirement 12.6;
// design, "Stream D"), run as a simulation the page can step once per frame (after Obsidian's
// live graph). No dependency: a simulation after Fruchterman and Reingold, with
// - starting positions from a hash of each node id, so the same workspace gives the same drawing;
// - a fixed number of iterations and a cooling step limit;
// - repulsion (k² / d) only between nodes in neighbouring cells of a uniform grid, so 500 nodes
//   stay fast;
// - a spring along each link with a rest length, and a gentle pull to the centre so unlinked
//   nodes stay in view;
// - four forces the user can tune: centre, repel, link strength and link distance;
// - the result centred and enlarged (at most 3 times) to fill the box.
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
  /** Earlier positions, in the simulation's own space (`Simulation.raw()`), to start from. */
  from?: ReadonlyMap<string, Point>;
  /** How hot a warm start begins, from 0 (still) to 1 (a full layout). */
  heat?: number;
  /** Nodes held still throughout, at points in the simulation space (the local graph's note). */
  pinned?: ReadonlyMap<string, Point>;
}
export interface Layout { width: number; height: number; positions: Map<string, Point> }

export const LAYOUT_DEFAULTS = { padding: 48, iterations: 300, ratio: 1.63, minWidth: 880, areaPerNode: 6000, fit: 3 } as const;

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

const add = (a: Float64Array, i: number, v: number) => { a[i] = a[i]! + v; };
const clamp = (v: number, low: number, high: number) => Math.min(high, Math.max(low, v));

export class Simulation {
  readonly width: number;
  readonly height: number;
  readonly ids: readonly string[];
  private readonly index: Map<string, number>;
  private readonly x: Float64Array;
  private readonly y: Float64Array;
  private readonly links: ReadonlyArray<readonly [number, number]>;
  private readonly box: { left: number; right: number; top: number; bottom: number; cx: number; cy: number };
  private readonly iterations: number;
  private readonly start: number;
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
    const { left, right, top, bottom } = this.box;
    this.start = Math.min(right - left, bottom - top) / 8;
    // Each undirected pair once, self-links and unknown ids dropped, in a fixed order.
    const pairs = new Set<number>();
    for (const [a, b] of edges) {
      const i = this.index.get(a), j = this.index.get(b);
      if (i === undefined || j === undefined || i === j) continue;
      pairs.add(Math.min(i, j) * n + Math.max(i, j));
    }
    this.links = [...pairs].sort((p, q) => p - q).map((p) => [Math.floor(p / n), p % n] as const);

    const from = options.from;
    const placed = new Array<boolean>(n).fill(false);
    order.forEach((id, i) => {
      const p = from?.get(id);
      if (p) { this.x[i] = clamp(p.x, left, right); this.y[i] = clamp(p.y, top, bottom); placed[i] = true; return; }
      const next = random(hash(id));
      this.x[i] = left + next() * (right - left);
      this.y[i] = top + next() * (bottom - top);
    });
    if (from && placed.some(Boolean)) {
      // A node new to a warm start begins beside a neighbour that was already placed.
      for (const [i, j] of this.links) {
        const [fresh, known] = placed[i] && !placed[j] ? [j, i] : placed[j] && !placed[i] ? [i, j] : [-1, -1];
        if (fresh < 0) continue;
        const next = random(hash(order[fresh]!));
        this.x[fresh] = clamp(this.x[known]! + (next() - 0.5) * this.start, left, right);
        this.y[fresh] = clamp(this.y[known]! + (next() - 0.5) * this.start, top, bottom);
        placed[fresh] = true;
      }
      this.heat(options.heat ?? 0.4);
    }
    for (const [id, p] of options.pinned ?? []) {
      const i = this.index.get(id);
      if (i === undefined) continue;
      this.x[i] = clamp(p.x, left, right); this.y[i] = clamp(p.y, top, bottom);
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
    const { x, y, box: { left, right, top, bottom, cx, cy } } = this;
    const { width, height } = this;
    const f = this.forces;
    const k = 0.75 * Math.sqrt(((right - left) * (bottom - top)) / n); // the ideal distance
    const k2 = k * k * (f.repel / DEFAULT_FORCES.repel);
    const reach = 2 * k; // repulsion is ignored beyond this, which the grid relies on
    const gravity = (k / Math.max(right - left, bottom - top)) * (f.centre / DEFAULT_FORCES.centre);
    const rest = 0.5 * k * (f.distance / DEFAULT_FORCES.distance);
    const aspect = (right - left) / Math.max(1, bottom - top);
    const cols = Math.max(1, Math.ceil(width / reach)), rows = Math.max(1, Math.ceil(height / reach));
    const dx = new Float64Array(n), dy = new Float64Array(n);
    const head = new Int32Array(cols * rows).fill(-1), nextInCell = new Int32Array(n), cellOf = new Int32Array(n);

    for (let i = n - 1; i >= 0; i--) {
      const c = Math.min(cols - 1, Math.max(0, Math.floor(x[i]! / reach)));
      const r = Math.min(rows - 1, Math.max(0, Math.floor(y[i]! / reach)));
      cellOf[i] = r * cols + c;
      nextInCell[i] = head[r * cols + c]!;
      head[r * cols + c] = i;
    }
    // Repulsion: each pair within reach once (j > i), from the 3 × 3 cells around i.
    if (k2 > 0) {
      for (let i = 0; i < n; i++) {
        const c = cellOf[i]! % cols, r = Math.floor(cellOf[i]! / cols);
        for (let rr = Math.max(0, r - 1); rr <= Math.min(rows - 1, r + 1); rr++) {
          for (let cc = Math.max(0, c - 1); cc <= Math.min(cols - 1, c + 1); cc++) {
            for (let j = head[rr * cols + cc]!; j !== -1; j = nextInCell[j]!) {
              if (j <= i) continue;
              let ex = x[i]! - x[j]!, ey = y[i]! - y[j]!;
              let d2 = ex * ex + ey * ey;
              if (d2 < 1e-6) {
                // Two nodes on one spot: part them in a direction fixed by their indices.
                ex = ((i * 31 + j * 17) % 13) - 6 || 1; ey = ((i * 7 + j * 29) % 11) - 5 || 1;
                d2 = ex * ex + ey * ey;
              }
              if (d2 >= reach * reach) continue;
              const d = Math.sqrt(d2);
              const push = k2 / d / d;
              add(dx, i, ex * push); add(dy, i, ey * push);
              add(dx, j, -ex * push); add(dy, j, -ey * push);
            }
          }
        }
      }
    }
    // Attraction along edges: a linear spring towards its rest length, which with the repulsion
    // keeps linked nodes a little over k apart. Fruchterman and Reingold's d² / k pulls a
    // well-connected graph into a tight ball, so it is not used.
    if (f.link > 0) {
      for (const [i, j] of this.links) {
        const ex = x[i]! - x[j]!, ey = y[i]! - y[j]!;
        const d = Math.sqrt(ex * ex + ey * ey) || 1;
        const pull = f.link * Math.max(0, 1 - rest / d);
        add(dx, i, -ex * pull); add(dy, i, -ey * pull);
        add(dx, j, ex * pull); add(dy, j, ey * pull);
      }
    }
    // The pull to the centre, stronger across the box's shorter side.
    for (let i = 0; i < n; i++) {
      add(dx, i, -gravity * (x[i]! - cx));
      add(dy, i, -gravity * aspect * (y[i]! - cy));
    }
    // Move each node at most the temperature, which cools to a small floor. A pinned node stays.
    const t = this.start * Math.max(0.02, 1 - this.step / this.iterations);
    for (let i = 0; i < n; i++) {
      if (this.pinned.has(i)) continue;
      const len = Math.sqrt(dx[i]! * dx[i]! + dy[i]! * dy[i]!);
      if (len > 0) {
        const m = Math.min(len, t) / len;
        x[i] = Math.min(right, Math.max(left, x[i]! + dx[i]! * m));
        y[i] = Math.min(bottom, Math.max(top, y[i]! + dy[i]! * m));
      }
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

  /** Positions in the simulation's own space, for a warm start. */
  raw(): Map<string, Point> {
    return new Map(this.ids.map((id, i) => [id, { x: this.x[i]!, y: this.y[i]! }]));
  }

  /** Centre the drawing in the box and enlarge it, up to 3 times, to fill the space inside the padding. */
  private transform(): { scale: number; mx: number; my: number } {
    if (this.frozen) return this.frozen;
    const { left, right, top, bottom } = this.box;
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (let i = 0; i < this.ids.length; i++) {
      minX = Math.min(minX, this.x[i]!); maxX = Math.max(maxX, this.x[i]!);
      minY = Math.min(minY, this.y[i]!); maxY = Math.max(maxY, this.y[i]!);
    }
    const fx = maxX - minX > 1e-6 ? (right - left) / (maxX - minX) : Infinity;
    const fy = maxY - minY > 1e-6 ? (bottom - top) / (maxY - minY) : Infinity;
    // It already fits inside, so it is never shrunk.
    const scale = Math.max(1, Math.min(LAYOUT_DEFAULTS.fit, fx, fy));
    return { scale, mx: (minX + maxX) / 2, my: (minY + maxY) / 2 };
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
    const { left, right, top, bottom, cx, cy } = this.box;
    const { scale, mx, my } = this.frozen!;
    this.x[i] = clamp(mx + (at.x - cx) / scale, left, right);
    this.y[i] = clamp(my + (at.y - cy) / scale, top, bottom);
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
