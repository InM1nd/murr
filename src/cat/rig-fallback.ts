// The old skeleton, built at load time — kept as the fallback while the cat built in Blender
// (models/cat/rig.py, issue #66) does not yet come with every pose, and for a cat.glb without
// a skeleton. Bones are placed from the body's landmarks (public/models/cat.json) and skin
// weights come from simple volumes round each bone, worked out on the welded points.

import * as THREE from 'three';
import { BONES, TAIL_REST, type BoneName } from './poses';

export interface FallbackInfo {
  height: number;
  body: { zf: number; zh: number; zButt: number };
  tail: { root: [number, number, number]; length: number; join: number };
}

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

function capsuleDist(p: THREE.Vector3, a: THREE.Vector3, b: THREE.Vector3) {
  const ab = b.clone().sub(a), ap = p.clone().sub(a);
  const t = clamp(ap.dot(ab) / Math.max(1e-6, ab.lengthSq()), 0, 1);
  return ap.sub(ab.multiplyScalar(t)).length();
}

/**
 * Bones for the cat and skin weights on `geo` (written as its skinIndex / skinWeight).
 * px: how far apart the legs stand; tailS: per vertex how far along the tail (-1 on the body);
 * headMask: per welded point how much belongs to the head (the jaw and chin).
 */
export function fallbackRig(
  geo: THREE.BufferGeometry, info: FallbackInfo, px: number,
  welded: { canon: Int32Array | number[]; nbr: number[][]; roots: number[] },
  tailS: Float32Array, headMask: Float32Array,
): { bones: Record<BoneName, THREE.Bone>; list: THREE.Bone[] } {
  const H = info.height, { zf, zh, zButt } = info.body;
  const pos = geo.getAttribute('position') as THREE.BufferAttribute;
  const n = pos.count, { canon, nbr, roots } = welded;
  const v = new THREE.Vector3();

  const TAIL_SEG = 5;
  const tailRoot = new THREE.Vector3(...info.tail.root);
  const tailDir = new THREE.Vector3(0, Math.sin(TAIL_REST), -Math.cos(TAIL_REST));
  const tailLen = info.tail.length;
  const bodyY = H * 0.41, legTop = H * 0.3, knee = H * 0.15, mid = (zf + zh) / 2;
  const tailAt = (k: number) => tailRoot.clone().addScaledVector(tailDir, (tailLen * k) / TAIL_SEG);
  const headC = new THREE.Vector3(0, H * 0.72, zf + 0.1);
  const defs: Array<{ name: BoneName; parent: BoneName | null; at: THREE.Vector3; a?: THREE.Vector3; b?: THREE.Vector3; r?: number }> = [
    { name: 'root', parent: null, at: new THREE.Vector3(0, bodyY, mid) },
    { name: 'hips', parent: 'root', at: new THREE.Vector3(0, bodyY, mid), a: new THREE.Vector3(0, bodyY, zButt + 0.2), b: new THREE.Vector3(0, bodyY, mid - 0.02), r: H * 0.2 },
    { name: 'chest', parent: 'root', at: new THREE.Vector3(0, bodyY, mid), a: new THREE.Vector3(0, bodyY, mid + 0.02), b: new THREE.Vector3(0, bodyY + 0.02, zf + 0.12), r: H * 0.2 },
    { name: 'head', parent: 'chest', at: new THREE.Vector3(0, H * 0.52, zf - 0.02), a: headC.clone().add(new THREE.Vector3(-0.2, 0, 0)), b: headC.clone().add(new THREE.Vector3(0.2, 0, 0)), r: H * 0.24 },
    { name: 'earL', parent: 'head', at: new THREE.Vector3(px * 1.15, H * 0.83, zf + 0.02), a: new THREE.Vector3(px * 1.2, H * 0.86, zf + 0.02), b: new THREE.Vector3(px * 1.45, H * 0.99, zf), r: H * 0.06 },
    { name: 'earR', parent: 'head', at: new THREE.Vector3(-px * 1.15, H * 0.83, zf + 0.02), a: new THREE.Vector3(-px * 1.2, H * 0.86, zf + 0.02), b: new THREE.Vector3(-px * 1.45, H * 0.99, zf), r: H * 0.06 },
    ...(([['fl', 1, zf, 'chest'], ['fr', -1, zf, 'chest'], ['hl', 1, zh, 'hips'], ['hr', -1, zh, 'hips']] as const).flatMap(([id, side, z, parent]) => [
      { name: `${id}U` as BoneName, parent: parent as BoneName, at: new THREE.Vector3(px * side, legTop, z), a: new THREE.Vector3(px * side, legTop - 0.03, z), b: new THREE.Vector3(px * side, knee, z), r: H * 0.085 },
      { name: `${id}L` as BoneName, parent: `${id}U` as BoneName, at: new THREE.Vector3(px * side, knee, z), a: new THREE.Vector3(px * side, knee, z), b: new THREE.Vector3(px * side, 0, z + 0.04), r: H * 0.085 },
    ])),
    // (thin volumes: the tail's own skin is assigned below, these only soften the rump around its root)
    ...Array.from({ length: TAIL_SEG }, (_, k) => ({ name: `tail${k + 1}` as BoneName, parent: (k ? `tail${k}` : 'hips') as BoneName, at: tailAt(k), a: tailAt(k), b: tailAt(k + 1), r: H * 0.03 })),
  ];
  const byName = new Map(defs.map((d) => [d.name, d]));
  const bones = {} as Record<BoneName, THREE.Bone>;
  for (const d of defs) { const b = new THREE.Bone(); b.name = d.name; bones[d.name] = b; }
  for (const d of defs) {
    const b = bones[d.name];
    if (d.parent) { bones[d.parent].add(b); b.position.copy(d.at).sub(byName.get(d.parent)!.at); }
    else b.position.copy(d.at);
  }

  // weights from "how deep inside each bone's volume is this vertex"
  const vol = defs.filter((d) => d.a);
  const K = vol.length;
  const W = new Float32Array(n * K);
  for (const i of roots) {
    v.fromBufferAttribute(pos, i);
    for (let k = 0; k < K; k++) {
      const d = vol[k];
      let q = capsuleDist(v, d.a!, d.b!) / d.r!;
      // the head is a flattened ball, not a sausage: measure it as an ellipsoid
      if (d.name === 'head') q = Math.hypot((v.x - headC.x) / (H * 0.33), (v.y - headC.y) / (H * 0.27), (v.z - headC.z) / (H * 0.25));
      W[i * K + k] = 1 / (Math.pow(q, 9) + 1e-4);
    }
  }
  const norm = (arr: Float32Array) => {
    for (const i of roots) {
      let s = 0;
      for (let k = 0; k < K; k++) s += arr[i * K + k];
      for (let k = 0; k < K; k++) arr[i * K + k] /= s || 1;
    }
  };
  norm(W);
  // soften the seams between bones: a few rounds of averaging with neighbours
  let cur = W;
  for (let it = 0; it < 5; it++) {
    const next = new Float32Array(cur.length);
    for (const i of roots) {
      const ns = nbr[i];
      for (let k = 0; k < K; k++) {
        let s = cur[i * K + k] * 2;
        for (const j of ns) s += cur[j * K + k] / ns.length * 2;
        next[i * K + k] = ns.length ? s / 4 : cur[i * K + k];
      }
    }
    cur = next;
  }
  norm(cur);
  // the tail's skin follows its own bones, two neighbours sharing every joint so it bends as a curve;
  // just past where it grows out of the rump it hands over from the hips gradually
  {
    const kTail = Array.from({ length: TAIL_SEG }, (_, k) => vol.findIndex((d) => d.name === `tail${k + 1}`));
    const join = info.tail.join;
    const own = new Float32Array(K);
    for (const i of roots) {
      const s = tailS[i];
      if (!(s >= 0)) continue;
      own.fill(0);
      const f = Math.min(s * TAIL_SEG, TAIL_SEG - 1e-4), b = Math.floor(f), fr = f - b;
      const prev = fr < 0.35 && b > 0 ? 0.5 * (1 - fr / 0.35) : 0;
      const next = fr > 0.65 && b < TAIL_SEG - 1 ? 0.5 * ((fr - 0.65) / 0.35) : 0;
      own[kTail[b]] = 1 - prev - next;
      if (prev) own[kTail[b - 1]] = prev;
      if (next) own[kTail[b + 1]] = next;
      const t = clamp((s - (join - 0.02)) / 0.14, 0, 1), k = t * t * (3 - 2 * t);
      for (let j = 0; j < K; j++) cur[i * K + j] = cur[i * K + j] * (1 - k) + own[j] * k;
    }
  }
  // the jaw and chin sit right above the chest, so the chest's volume claims them; hand them back to the head
  {
    const kHead = vol.findIndex((d) => d.name === 'head');
    for (const i of roots) {
      const m = headMask[i];
      if (m <= 0) continue;
      for (let k = 0; k < K; k++) cur[i * K + k] *= 1 - m;
      cur[i * K + kHead] += m;
    }
  }
  const skinIndex = new Uint16Array(n * 4), skinWeight = new Float32Array(n * 4);
  const volBone = vol.map((d) => BONES.indexOf(d.name));
  for (let i = 0; i < n; i++) {
    const c = canon[i];
    const row = Array.from({ length: K }, (_, k) => [cur[c * K + k], k] as [number, number]).sort((a, b) => b[0] - a[0]).slice(0, 4);
    const s = row.reduce((t, r) => t + r[0], 0) || 1;
    row.forEach((r, j) => { skinIndex[i * 4 + j] = volBone[r[1]]; skinWeight[i * 4 + j] = r[0] / s; });
  }
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndex, 4));
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeight, 4));
  return { bones, list: BONES.map((b) => bones[b]) };
}
