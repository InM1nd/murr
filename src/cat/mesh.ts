// What Cat3D works out from the cat's shape alone, as plain functions over vertex arrays.
//
// The built mesh (public/models/cat.glb) is split along the seams of the atlas: a point on a
// seam is stored once per UV island. Anything that spreads over the surface — skin weights,
// crease shade, the jaw — must treat those copies as one point, or the copies drift apart
// and the skin tears along the seams when the cat moves. So it all runs on welded points.

export interface Welded {
  /** For every vertex, the first vertex stored at the same spot (itself if it is the first). */
  canon: Int32Array;
  /** Neighbours of each welded point, by their welded ids (filled only for those ids). */
  nbr: number[][];
}

export function weld(pos: ArrayLike<number>, index: ArrayLike<number>): Welded {
  const n = pos.length / 3;
  const canon = new Int32Array(n);
  const first = new Map<string, number>();
  const q = (v: number) => Math.round(v * 1e5);
  for (let i = 0; i < n; i++) {
    const key = `${q(pos[i * 3])},${q(pos[i * 3 + 1])},${q(pos[i * 3 + 2])}`;
    const c = first.get(key);
    if (c === undefined) { first.set(key, i); canon[i] = i; } else canon[i] = c;
  }
  const nbr: number[][] = Array.from({ length: n }, () => []);
  for (let f = 0; f < index.length; f += 3) {
    const a = canon[index[f]], b = canon[index[f + 1]], c = canon[index[f + 2]];
    nbr[a].push(b, c); nbr[b].push(a, c); nbr[c].push(a, b);
  }
  return { canon, nbr };
}

const smooth = (a: number, b: number, v: number) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

/**
 * How much each vertex belongs to the head rather than the chest (0..1). The jaw and chin sit
 * right above the chest, so the chest's volume claims them and the mouth would leave the chin
 * behind when the head turns. The slope under the jaw (facing down, between the mouth and the
 * neck crease) goes to the head, fading out towards the crease; so does the face in front of it.
 * Positions in game space: y up, z towards the nose. H = height, zf = where the front paws stand.
 */
export function jawMask(pos: ArrayLike<number>, nrm: ArrayLike<number>, w: Welded, H: number, zf: number): Float32Array {
  const n = pos.length / 3;
  const { canon, nbr } = w;
  const at = (i: number, k: number) => pos[i * 3 + k];
  const dist3 = (i: number, j: number) => Math.hypot(at(i, 0) - at(j, 0), at(i, 1) - at(j, 1), at(i, 2) - at(j, 2));
  const inS = new Uint8Array(n);
  const ids: number[] = [];
  for (let i = 0; i < n; i++) {
    if (canon[i] !== i || !nbr[i].length) continue;
    const y = at(i, 1), z = at(i, 2);
    if (y > H * 0.45 && y < H * 0.562 && z > zf - 0.02 && nrm[i * 3 + 1] < -0.15) { inS[i] = 1; ids.push(i); }
  }
  // how far each point of the slope is from the neck crease, along the surface
  // (the edge under the mouth is not where it is measured from: that is the jaw's own front)
  const dist = new Float32Array(n).fill(1e9);
  let queue: number[] = [];
  for (const i of ids) for (const j of nbr[i]) {
    if (inS[j]) continue;
    if (at(j, 1) < H * 0.5 || at(j, 2) < zf + 0.02) { dist[i] = Math.min(dist[i], dist3(i, j) * 0.5); queue.push(i); }
  }
  while (queue.length) {
    const next: number[] = [];
    for (const i of queue) for (const j of nbr[i]) {
      if (!inS[j]) continue;
      const d = dist[i] + dist3(i, j);
      if (d < dist[j] - 1e-5) { dist[j] = d; next.push(j); }
    }
    queue = next;
  }
  const mask = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const c = canon[i];
    if (c !== i) continue;
    if (inS[i]) mask[i] = smooth(0, 0.07, dist[i]);
    else if (at(i, 2) > zf + 0.12) mask[i] = smooth(H * 0.5, H * 0.56, at(i, 1));
  }
  for (let i = 0; i < n; i++) mask[i] = mask[canon[i]];
  return mask;
}
