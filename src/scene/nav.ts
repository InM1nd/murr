// Finding a way across the floor. The floor is a rectangle, furniture is circles, and a
// path is a few straight legs that keep clear of them. No grid, no graphics: plain
// numbers in, a list of points out. Spec: docs/specs/01-scene.md, "Проходимость".

export interface Pt { x: number; z: number }
/** A thing standing on the floor: its centre and the radius of its footprint. */
export interface Obstacle extends Pt { r: number }
export interface Bounds { x0: number; x1: number; z0: number; z1: number }

/** How far the cat's middle stays from the edge of a footprint (it has a body of its own). */
export const CLEARANCE = 0.3;
/** Detour points sit on a ring this much further out, so the legs between them still clear the footprint. */
const RING = 0.12, RING_POINTS = 12;

const dist = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.z - b.z);

/** Closest distance from the segment a–b to the point c. */
function segDist(a: Pt, b: Pt, c: Pt): number {
  const dx = b.x - a.x, dz = b.z - a.z, len2 = dx * dx + dz * dz;
  const t = len2 ? Math.max(0, Math.min(1, ((c.x - a.x) * dx + (c.z - a.z) * dz) / len2)) : 0;
  return Math.hypot(a.x + dx * t - c.x, a.z + dz * t - c.z);
}

/**
 * The way from `from` to `to`: the points to walk through, ending with `to` itself.
 * A straight line when nothing is in the way. Footprints that the start or the goal
 * lies inside (the cat is getting out of its bed, or into it) do not block that end.
 * If there is no way round at all, the straight line is returned rather than nothing.
 */
export function findPath(from: Pt, to: Pt, obstacles: readonly Obstacle[], bounds: Bounds): Pt[] {
  const reach = (o: Obstacle) => o.r + CLEARANCE;
  const around = (p: Pt) => obstacles.filter((o) => dist(p, o) < reach(o));
  const fromIn = around(from), toIn = around(to);
  const clear = (a: Pt, b: Pt, skip: readonly Obstacle[]) =>
    obstacles.every((o) => skip.includes(o) || segDist(a, b, o) >= reach(o) - 1e-6);
  if (clear(from, to, [...fromIn, ...toIn])) return [to];

  // detour points: a ring round every footprint, kept if on the floor and not inside a neighbour's berth
  const nodes: Pt[] = [from, to];
  for (const o of obstacles) {
    const R = reach(o) + RING;
    for (let i = 0; i < RING_POINTS; i++) {
      const a = (i / RING_POINTS) * Math.PI * 2;
      const p = { x: o.x + Math.cos(a) * R, z: o.z + Math.sin(a) * R };
      if (p.x < bounds.x0 || p.x > bounds.x1 || p.z < bounds.z0 || p.z > bounds.z1) continue;
      if (obstacles.some((q) => q !== o && dist(p, q) < reach(q))) continue;
      nodes.push(p);
    }
  }
  const skipFor = (i: number, j: number) => [...(i === 0 || j === 0 ? fromIn : []), ...(i === 1 || j === 1 ? toIn : [])];

  // A* from node 0 to node 1; legs are checked only when a node is expanded
  const n = nodes.length;
  const g = new Array<number>(n).fill(Infinity), prev = new Array<number>(n).fill(-1), done = new Array<boolean>(n).fill(false);
  g[0] = 0;
  for (;;) {
    let cur = -1, best = Infinity;
    for (let i = 0; i < n; i++) if (!done[i] && g[i] + dist(nodes[i], to) < best) { best = g[i] + dist(nodes[i], to); cur = i; }
    if (cur < 0) return [to];
    if (cur === 1) break;
    done[cur] = true;
    for (let j = 0; j < n; j++) {
      if (done[j]) continue;
      const d = g[cur] + dist(nodes[cur], nodes[j]);
      if (d < g[j] && clear(nodes[cur], nodes[j], skipFor(cur, j))) { g[j] = d; prev[j] = cur; }
    }
  }
  const path: Pt[] = [];
  for (let i = 1; i > 0; i = prev[i]) path.unshift(nodes[i]);
  return path;
}

/** Length of a path that starts at `from`. */
export function pathLength(from: Pt, path: readonly Pt[]): number {
  let total = 0, at = from;
  for (const p of path) { total += dist(at, p); at = p; }
  return total;
}
