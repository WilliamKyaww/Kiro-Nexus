// A deterministic force-directed layout for the graph (wireframe features, Requirement 12.6;
// design, "Stream D"). No dependency: a simulation after Fruchterman and Reingold, with
// - starting positions from a hash of each node id, so the same workspace gives the same drawing;
// - a fixed number of iterations and a cooling step limit;
// - repulsion (k² / d) only between nodes in neighbouring cells of a uniform grid, so 500 nodes
//   stay fast;
// - a linear spring along each link, and a gentle pull to the centre so unlinked nodes stay in
//   view;
// - the result centred and enlarged (at most 3 times) to fill the box.
// Nodes and edges are put in a fixed order first, so the input's order does not matter either.

export interface Point { x: number; y: number }
export interface LayoutOptions {
  width?: number;
  height?: number;
  /** Space kept clear inside each side of the box, for node shapes and labels. */
  padding?: number;
  iterations?: number;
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

export function layoutGraph(ids: readonly string[], edges: ReadonlyArray<readonly [string, string]>, options: LayoutOptions = {}): Layout {
  const order = [...new Set(ids)].sort();
  const n = order.length;
  const size = layoutSize(n);
  const width = options.width ?? size.width;
  const height = options.height ?? size.height;
  const pad = Math.min(options.padding ?? LAYOUT_DEFAULTS.padding, width / 4, height / 4);
  const iterations = options.iterations ?? LAYOUT_DEFAULTS.iterations;
  const positions = new Map<string, Point>();
  if (n === 0) return { width, height, positions };
  const left = pad, right = width - pad, top = pad, bottom = height - pad;
  const cx = width / 2, cy = height / 2;
  if (n === 1) { positions.set(order[0]!, { x: cx, y: cy }); return { width, height, positions }; }

  const index = new Map(order.map((id, i) => [id, i]));
  const x = new Float64Array(n), y = new Float64Array(n);
  order.forEach((id, i) => {
    const next = random(hash(id));
    x[i] = left + next() * (right - left);
    y[i] = top + next() * (bottom - top);
  });
  // Each undirected pair once, self-links and unknown ids dropped, in a fixed order.
  const pairs = new Set<number>();
  for (const [a, b] of edges) {
    const i = index.get(a), j = index.get(b);
    if (i === undefined || j === undefined || i === j) continue;
    pairs.add(Math.min(i, j) * n + Math.max(i, j));
  }
  const links = [...pairs].sort((p, q) => p - q).map((p) => [Math.floor(p / n), p % n] as const);

  const k = 0.75 * Math.sqrt(((right - left) * (bottom - top)) / n); // the ideal distance
  const k2 = k * k;
  const reach = 2 * k; // repulsion is ignored beyond this, which the grid relies on
  const gravity = k / Math.max(right - left, bottom - top);
  const aspect = (right - left) / Math.max(1, bottom - top);
  const cols = Math.max(1, Math.ceil(width / reach)), rows = Math.max(1, Math.ceil(height / reach));
  const dx = new Float64Array(n), dy = new Float64Array(n);
  const head = new Int32Array(cols * rows), nextInCell = new Int32Array(n), cellOf = new Int32Array(n);
  const start = Math.min(right - left, bottom - top) / 8;

  for (let step = 0; step < iterations; step++) {
    dx.fill(0); dy.fill(0); head.fill(-1);
    for (let i = n - 1; i >= 0; i--) {
      const c = Math.min(cols - 1, Math.max(0, Math.floor(x[i]! / reach)));
      const r = Math.min(rows - 1, Math.max(0, Math.floor(y[i]! / reach)));
      cellOf[i] = r * cols + c;
      nextInCell[i] = head[r * cols + c]!;
      head[r * cols + c] = i;
    }
    // Repulsion: each pair within reach once (j > i), from the 3 × 3 cells around i.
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
            const f = k2 / d / d;
            add(dx, i, ex * f); add(dy, i, ey * f);
            add(dx, j, -ex * f); add(dy, j, -ey * f);
          }
        }
      }
    }
    // Attraction along edges.
    for (const [i, j] of links) {
      // A linear spring (magnitude d), which balances the repulsion at d = k. Fruchterman and
      // Reingold's d² / k pulls a well-connected graph into a tight ball, so it is not used.
      const ex = x[i]! - x[j]!, ey = y[i]! - y[j]!;
      add(dx, i, -ex); add(dy, i, -ey);
      add(dx, j, ex); add(dy, j, ey);
    }
    // The pull to the centre, stronger across the box's shorter side.
    for (let i = 0; i < n; i++) {
      add(dx, i, -gravity * (x[i]! - cx));
      add(dy, i, -gravity * aspect * (y[i]! - cy));
    }
    // Move each node at most the temperature, which cools to a small floor.
    const t = start * Math.max(0.02, 1 - step / iterations);
    for (let i = 0; i < n; i++) {
      const len = Math.sqrt(dx[i]! * dx[i]! + dy[i]! * dy[i]!);
      if (len > 0) {
        const m = Math.min(len, t) / len;
        x[i] = Math.min(right, Math.max(left, x[i]! + dx[i]! * m));
        y[i] = Math.min(bottom, Math.max(top, y[i]! + dy[i]! * m));
      }
    }
  }

  // Centre the drawing in the box and enlarge it, up to it times, to fill the space inside the
  // padding. It already fits inside, so it is never shrunk.
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (let i = 0; i < n; i++) { minX = Math.min(minX, x[i]!); maxX = Math.max(maxX, x[i]!); minY = Math.min(minY, y[i]!); maxY = Math.max(maxY, y[i]!); }
  const fx = maxX - minX > 1e-6 ? (right - left) / (maxX - minX) : Infinity;
  const fy = maxY - minY > 1e-6 ? (bottom - top) / (maxY - minY) : Infinity;
  const scale = Math.max(1, Math.min(LAYOUT_DEFAULTS.fit, fx, fy));
  const mx = (minX + maxX) / 2, my = (minY + maxY) / 2;
  const round = (v: number, low: number, high: number) => Math.min(high, Math.max(low, Math.round(v * 10) / 10));
  order.forEach((id, i) => positions.set(id, { x: round(cx + (x[i]! - mx) * scale, left, right), y: round(cy + (y[i]! - my) * scale, top, bottom) }));
  return { width, height, positions };
}
