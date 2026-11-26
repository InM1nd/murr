// Barsik in real 3D.
//
// The cat's shape and its painted texture are built offline (`npm run cat`, models/cat/):
// the generated mesh repaired, a real tail added, the reference pictures baked into one atlas.
// What is left for load time is what depends on how the cat moves:
//   1. RIG    — a small skeleton placed from the body's landmarks (public/models/cat.json),
//               skin weights computed from simple volumes around each bone.
//   2. ANIMATE— poses are plain tables of bone rotations (src/cat/poses.ts), blended smoothly,
//               with procedural layers on top (breathing, tail, ears, look-at, walk cycle).
//   3. DRAW   — the atlas, with the eyes, lids and fur strands drawn by the shader (src/cat/shader.ts).

import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { jawMask, weld } from './cat/mesh';
import { BONES, POSES, TAIL_REST, type BoneName, type Pose, type PoseName, type Rot } from './cat/poses';
import { FRAG, VERT } from './cat/shader';

export { POSES, type PoseName };

/** What the cat build writes next to the mesh (game space: y up, z towards the nose). */
interface CatInfo {
  height: number;
  /** where the front and hind paws stand and where the rump ends, along z */
  body: { zf: number; zh: number; zButt: number };
  /** join: how far along the tail (0..1) it grows out of the rump */
  tail: { root: [number, number, number]; up: number; length: number; radius: number; join: number };
  /** how the front picture lay over the cat: the eyes are drawn at their place in it */
  front: { u: number; scale: number; v1: number; cx: number };
  face: [number, number, number];
  eyes: Array<{ u: number; v: number; rx: number; ry: number; lids: Array<[number, number, number]> }>;
}

// the fur, in the cat's units (it is about 2 tall): how deep the coat stands off the skin, how thick one strand is
const FUR_DEPTH = 0.032;
const FUR_STRAND = 0.011;

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

function capsuleDist(p: THREE.Vector3, a: THREE.Vector3, b: THREE.Vector3) {
  const ab = b.clone().sub(a), ap = p.clone().sub(a);
  const t = clamp(ap.dot(ab) / Math.max(1e-6, ab.lengthSq()), 0, 1);
  return ap.sub(ab.multiplyScalar(t)).length();
}

export interface Cat3DOptions { shells?: number; /** plain clay: the shape without its paint (debugging) */ debug?: boolean }

export class Cat3D {
  group = new THREE.Group();
  material!: THREE.ShaderMaterial;
  bones = {} as Record<BoneName, THREE.Bone>;
  rest = {} as Record<BoneName, THREE.Vector3>;
  height = 2;
  info = { zf: 0, zh: 0, px: 0, zButt: 0, zMin: 0, zMax: 0 };
  private shells: THREE.SkinnedMesh[] = [];
  private whiskers: THREE.Group[] = [];
  private saccade: [number, number] = [0, 0];
  private saccadeAt = 1;
  private gazeX = 0; private gazeY = 0;
  private from: Pose = {};
  private to: Pose = {};
  private blend = 1;
  private blendSpeed = 3;
  private t = 0;
  private walk = 0;       // 0..1 weight of the walk cycle
  private walkTarget = 0;
  private walkPhase = 0;
  private lookX = 0; private lookY = 0; private lookTX = 0; private lookTY = 0;
  private yaw = 0; private yawTarget = 0;
  private blinkAt = 2; private blinkT = -1;
  private earAt = 3; private earT = -1; private earSide = 1;
  private jump = -1; private jumpDir = 0;
  private squash = -1;
  /** Targets, eased every frame. half = drowsy lids, pupil = 0.6 (slit) … 1.35 (wide). */
  eyes = { closed: 0, happy: 0, angry: 0, half: 0, pupil: 1 };
  private eyesNow = { closed: 0, happy: 0, angry: 0, half: 0, pupil: 1 };
  tailEnergy = 0.25;      // 0 calm sway … 1 lashing
  shiver = 0;             // purr vibration
  poseName: PoseName = 'stand';

  static async load(base = '/models/', opts: Cat3DOptions = {}): Promise<Cat3D> {
    const [info, gltf, atlas] = await Promise.all([
      fetch(base + 'cat.json').then((r) => r.json() as Promise<CatInfo>),
      new GLTFLoader().loadAsync(base + 'cat.glb'),
      new THREE.TextureLoader().loadAsync(base + 'cat-atlas.webp'),
    ]);
    // the atlas holds the pictures' colours as they are; glTF's UVs count v from the top
    atlas.colorSpace = THREE.NoColorSpace;
    atlas.flipY = false;
    atlas.anisotropy = 4;
    let src: THREE.Mesh | null = null;
    gltf.scene.traverse((o) => { if ((o as THREE.Mesh).isMesh && !src) src = o as THREE.Mesh; });
    if (!src) throw new Error('no mesh in model');
    const cat = new Cat3D();
    cat.build((src as THREE.Mesh).geometry.clone(), info, atlas, opts);
    return cat;
  }

  // ------------------------------------------------------------------ build
  private build(geo: THREE.BufferGeometry, info: CatInfo, atlas: THREE.Texture, opts: Cat3DOptions) {
    // (the normals come with the mesh: recomputing them would crease the shading along the atlas seams)
    geo.computeBoundingBox();
    geo.translate(0, -geo.boundingBox!.min.y, 0); // paws on y = 0
    geo.computeBoundingBox();
    const bb = geo.boundingBox!;
    const H = (this.height = info.height);
    const pos = geo.getAttribute('position') as THREE.BufferAttribute;
    const nrm = geo.getAttribute('normal') as THREE.BufferAttribute;
    const n = pos.count;
    const P = (i: number, out = new THREE.Vector3()) => out.fromBufferAttribute(pos, i);
    const v = new THREE.Vector3();
    const { canon, nbr } = weld(pos.array as Float32Array, geo.getIndex()!.array as ArrayLike<number>);
    const roots: number[] = [];
    for (let i = 0; i < n; i++) if (canon[i] === i) roots.push(i);

    // per vertex: how far along the tail it is (0..1), -1 on the body
    const tailMark = geo.getAttribute('_tail') as THREE.BufferAttribute | undefined;
    const tailS = new Float32Array(n).fill(-1);
    if (tailMark) for (let i = 0; i < n; i++) if (tailMark.getX(i) > 0.5) tailS[i] = tailMark.getX(i) - 1;

    // how far apart the legs stand: the mean |x| of the paws' soles
    let px = 0, pc = 0;
    for (let i = 0; i < n; i++) { P(i, v); if (v.y < H * 0.06 && tailS[i] < 0) { px += Math.abs(v.x); pc++; } }
    px /= Math.max(1, pc);
    const { zf, zh, zButt } = info.body;
    this.info = { zf, zh, px, zButt, zMin: bb.min.z, zMax: bb.max.z };

    const headMask = jawMask(pos.array as Float32Array, nrm.array as Float32Array, { canon, nbr }, H, zf);

    // ---- paint
    const lid = (k: number) => info.eyes[k >> 2].lids[k & 3];
    // how many atlas UV units one unit of the cat's surface takes (the atlas's islands all have
    // the same density), so the fur strands can be given a size in the cat's own units
    let area3 = 0, areaUV = 0;
    {
      const uv = geo.getAttribute('uv') as THREE.BufferAttribute;
      const idx = geo.getIndex()!;
      const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
      for (let f = 0; f < idx.count; f += 3) {
        const i = idx.getX(f), j = idx.getX(f + 1), k = idx.getX(f + 2);
        P(i, a); P(j, b); P(k, c);
        area3 += b.sub(a).cross(c.sub(a)).length() / 2;
        areaUV += Math.abs((uv.getX(j) - uv.getX(i)) * (uv.getY(k) - uv.getY(i)) - (uv.getX(k) - uv.getX(i)) * (uv.getY(j) - uv.getY(i))) / 2;
      }
    }
    const uvPerUnit = Math.sqrt(areaUV / Math.max(area3, 1e-6));
    this.material = new THREE.ShaderMaterial({
      vertexShader: VERT, fragmentShader: FRAG,
      uniforms: {
        tAtlas: { value: atlas },
        uFront: { value: new THREE.Vector4(info.front.u, info.front.scale, info.front.v1, info.front.cx) },
        uFace: { value: new THREE.Vector4(info.face[0], info.face[1], info.face[2], 0) },
        uEye: { value: info.eyes.map((e) => new THREE.Vector4(e.u, e.v, e.rx, e.ry)) },
        uLid: { value: Array.from({ length: 8 }, (_, k) => new THREE.Vector3(...lid(k))) },
        uLids: { value: new THREE.Vector4(0, 0, 0, 0) }, uGaze: { value: new THREE.Vector3(0, 0, 1) },
        uHeight: { value: H },
        uShell: { value: 0 }, uShellT: { value: 0 },
        uFurScale: { value: 1 / (FUR_STRAND * uvPerUnit) },
        uTint: { value: new THREE.Color(1, 1, 1) },
        uDebug: { value: opts.debug ? 1 : 0 },
      },
    });

    // ---- rig: bones from proportions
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
    for (const d of defs) {
      const b = new THREE.Bone();
      b.name = d.name;
      this.bones[d.name] = b;
      this.rest[d.name] = d.at.clone();
    }
    for (const d of defs) {
      const b = this.bones[d.name];
      if (d.parent) { this.bones[d.parent].add(b); b.position.copy(d.at).sub(byName.get(d.parent)!.at); }
      else b.position.copy(d.at);
    }

    // ---- skin: weights from "how deep inside each bone's volume is this vertex",
    // worked out on the welded points and copied to their copies along the atlas seams
    const vol = defs.filter((d) => d.a);
    const K = vol.length;
    const W = new Float32Array(n * K);
    for (const i of roots) {
      P(i, v);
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
    // the tail grows out of the rump as one surface, so just past the join it hands over from the hips gradually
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
    const boneList = BONES.map((b) => this.bones[b]);
    const volBone = vol.map((d) => BONES.indexOf(d.name));
    for (let i = 0; i < n; i++) {
      const c = canon[i];
      const row = Array.from({ length: K }, (_, k) => [cur[c * K + k], k] as [number, number]).sort((a, b) => b[0] - a[0]).slice(0, 4);
      const s = row.reduce((t, r) => t + r[0], 0) || 1;
      row.forEach((r, j) => { skinIndex[i * 4 + j] = volBone[r[1]]; skinWeight[i * 4 + j] = r[0] / s; });
    }
    geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndex, 4));
    geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeight, 4));

    // ---- depth cue: how deep each point sits in a crease. Compare the surface with a
    // heavily smoothed copy of itself; where the smooth copy bulges out past the real
    // surface, that point is in a fold (neck, between the legs, ear roots) and gets shade.
    {
      let sm = Float32Array.from(pos.array as Float32Array);
      for (let it = 0; it < 14; it++) {
        const next = Float32Array.from(sm);
        for (const i of roots) {
          const ns = nbr[i];
          if (!ns.length) continue;
          let x = 0, y = 0, z = 0;
          for (const j of ns) { x += sm[j * 3]; y += sm[j * 3 + 1]; z += sm[j * 3 + 2]; }
          next[i * 3] = (sm[i * 3] + x / ns.length) / 2; next[i * 3 + 1] = (sm[i * 3 + 1] + y / ns.length) / 2; next[i * 3 + 2] = (sm[i * 3 + 2] + z / ns.length) / 2;
        }
        sm = next;
      }
      let ao = new Float32Array(n);
      for (const i of roots) {
        const depth = (sm[i * 3] - pos.getX(i)) * nrm.getX(i) + (sm[i * 3 + 1] - pos.getY(i)) * nrm.getY(i) + (sm[i * 3 + 2] - pos.getZ(i)) * nrm.getZ(i);
        ao[i] = 1 - clamp(depth / 0.035, 0, 1) * 0.5;
      }
      for (let it = 0; it < 3; it++) {
        const next = Float32Array.from(ao);
        for (const i of roots) { let s = ao[i]; for (const j of nbr[i]) s += ao[j]; next[i] = s / (nbr[i].length + 1); }
        ao = next;
      }
      for (let i = 0; i < n; i++) ao[i] = ao[canon[i]];
      geo.setAttribute('ao', new THREE.Float32BufferAttribute(ao, 1));
    }

    const skeleton = new THREE.Skeleton(boneList);
    const mesh = new THREE.SkinnedMesh(geo, this.material);
    mesh.add(this.bones.root);
    mesh.bind(skeleton);
    mesh.frustumCulled = false;
    mesh.castShadow = true;          // only the body: the fur shells and whiskers throw none
    this.group.add(mesh);

    // ---- whiskers: real ones, thin and tapered, rooted on the muzzle and riding the head bone
    {
      const surfaceZ = (x: number, y: number) => {
        let z = zf;
        for (let i = 0; i < n; i++) { P(i, v); if (Math.abs(v.x - x) < 0.04 && Math.abs(v.y - y) < 0.04 && v.z > z) z = v.z; }
        return z;
      };
      const mat = new THREE.MeshBasicMaterial({ color: 0xfff6ea, transparent: true, opacity: 0.9 });
      // root x, root y (× height), then how far the tip goes sideways / up / back
      const defs: Array<[number, number, number, number, number]> = [
        [0.18, 0.628, 0.36, 0.07, -0.1], [0.2, 0.61, 0.42, -0.02, -0.13], [0.18, 0.592, 0.35, -0.11, -0.1],
      ];
      for (const side of [1, -1]) {
        const pivot = new THREE.Vector3(0.17 * side, H * 0.608, surfaceZ(0.17 * side, H * 0.608) - 0.03);
        const g = new THREE.Group();
        g.position.copy(pivot).sub(this.rest.head);
        for (const [bx, by, dx, dy2, dz] of defs) {
          const root = new THREE.Vector3(bx * side, H * by, surfaceZ(bx * side, H * by) - 0.02).sub(pivot);
          const tipP = root.clone().add(new THREE.Vector3(dx * side, dy2, dz));
          const midP = root.clone().lerp(tipP, 0.5).add(new THREE.Vector3(0, 0.045, 0.06));
          const curve = new THREE.QuadraticBezierCurve3(root, midP, tipP);
          const SEG = 14, RAD = 5;
          const tube = new THREE.TubeGeometry(curve, SEG, 0.0042, RAD, false);
          const tp = tube.getAttribute('position') as THREE.BufferAttribute;
          const centre = new THREE.Vector3(), q = new THREE.Vector3();
          for (let i = 0; i <= SEG; i++) {
            curve.getPointAt(i / SEG, centre);
            for (let j = 0; j <= RAD; j++) {
              const k = i * (RAD + 1) + j;
              q.fromBufferAttribute(tp, k).sub(centre).multiplyScalar(1 - 0.85 * (i / SEG)).add(centre);
              tp.setXYZ(k, q.x, q.y, q.z);
            }
          }
          g.add(new THREE.Mesh(tube, mat));
        }
        this.bones.head.add(g);
        this.whiskers.push(g);
      }
    }

    // ---- fur: a few translucent shells give the silhouette a felted fuzz
    const shells = opts.shells ?? 0;
    for (let s = 1; s <= shells; s++) {
      const m = this.material.clone();
      // clones share textures but need their own shell uniforms
      m.uniforms.uShell = { value: (s / shells) * FUR_DEPTH };
      m.uniforms.uShellT = { value: s / shells };
      m.transparent = true; m.depthWrite = false;
      const sm = new THREE.SkinnedMesh(geo, m);
      sm.bind(skeleton, mesh.bindMatrix);
      sm.frustumCulled = false; sm.renderOrder = s;
      this.group.add(sm);
      this.shells.push(sm);
    }
  }

  private eachMaterial(fn: (m: THREE.ShaderMaterial) => void) {
    fn(this.material);
    for (const s of this.shells) fn(s.material as THREE.ShaderMaterial);
  }
  /** How many of the fur shells to draw (0 = none), spread evenly through the coat's depth. */
  setFur(layers: number) {
    const n = this.shells.length;
    this.shells.forEach((m, i) => { m.visible = Math.round(((i + 1) * layers) / n) !== Math.round((i * layers) / n); });
  }
  setTint(r: number, g: number, b: number) { this.eachMaterial((m) => (m.uniforms.uTint.value as THREE.Color).setRGB(r, g, b)); }

  // ------------------------------------------------------------------ control
  setPose(name: PoseName, seconds = 0.6) {
    if (name === this.poseName) return;
    this.from = this.current();
    this.to = POSES[name];
    this.poseName = name;
    this.blend = 0;
    this.blendSpeed = 1 / Math.max(0.05, seconds);
  }
  /** Where the head turns: -1..1 (left/right from the viewer), -1..1 (up/down). */
  look(nx: number, ny: number) { this.lookTX = clamp(nx, -1, 1); this.lookTY = clamp(ny, -1, 1); }
  /** Turn the whole body (radians, 0 = facing the camera). */
  face(yaw: number) { this.yawTarget = yaw; }
  setWalking(on: boolean) { this.walkTarget = on ? 1 : 0; }
  hop(dir = 0) { this.jump = 0; this.jumpDir = dir; }
  boop() { this.squash = 0; }

  private current(): Pose {
    const e = (t: number) => t * t * (3 - 2 * t);
    const k = e(clamp(this.blend, 0, 1));
    const out: Pose = { y: lerp(this.from.y ?? 0, this.to.y ?? 0, k), z: lerp(this.from.z ?? 0, this.to.z ?? 0, k) };
    for (const b of BONES) {
      const a = this.from[b] ?? [0, 0, 0], c = this.to[b] ?? [0, 0, 0];
      out[b] = [lerp(a[0], c[0], k), lerp(a[1], c[1], k), lerp(a[2], c[2], k)];
    }
    return out;
  }

  // ------------------------------------------------------------------ frame
  update(dt: number) {
    dt = Math.min(dt, 0.1);
    this.t += dt;
    const t = this.t;
    this.blend = Math.min(1, this.blend + dt * this.blendSpeed);
    const p = this.current();
    const ease = (cur: number, target: number, rate: number) => cur + (target - cur) * (1 - Math.exp(-dt * rate));
    this.walk = ease(this.walk, this.walkTarget, 9);
    this.lookX = ease(this.lookX, this.lookTX, 7);
    this.lookY = ease(this.lookY, this.lookTY, 7);
    let dy = this.yawTarget - this.yaw;
    dy = Math.atan2(Math.sin(dy), Math.cos(dy));
    this.yaw += dy * (1 - Math.exp(-dt * 7));
    for (const k of ['closed', 'happy', 'angry', 'half', 'pupil'] as const) this.eyesNow[k] = ease(this.eyesNow[k], this.eyes[k], k === 'pupil' ? 5 : 10);

    const R: Record<string, Rot> = {};
    for (const b of BONES) R[b] = [...(p[b] as Rot)] as Rot;
    let y = p.y ?? 0;
    const lying = this.poseName === 'lie';
    const w = this.walk;

    // breathing
    const breath = Math.sin(t * (lying ? 1.5 : 2.1));
    R.chest[0] += breath * 0.012;
    y += breath * 0.006 * (1 - w);

    // walk cycle: diagonal pairs of legs, a little bounce and sway
    if (w > 0.001) {
      this.walkPhase += dt * 11;
      const ph = this.walkPhase, s = Math.sin(ph), c = Math.sin(ph + Math.PI);
      const A = 0.62 * w;
      R.flU[0] += s * A; R.hrU[0] += s * A; R.frU[0] += c * A; R.hlU[0] += c * A;
      R.flL[0] += Math.max(0, -Math.cos(ph)) * 0.7 * w; R.hrL[0] += Math.max(0, -Math.cos(ph)) * 0.7 * w;
      R.frL[0] += Math.max(0, Math.cos(ph)) * 0.7 * w; R.hlL[0] += Math.max(0, Math.cos(ph)) * 0.7 * w;
      y += Math.abs(Math.sin(ph)) * 0.035 * w;
      R.root[2] += Math.sin(ph) * 0.045 * w;
      R.hips[1] += Math.sin(ph) * 0.09 * w; R.chest[1] -= Math.sin(ph) * 0.07 * w;
      R.head[0] += Math.sin(ph * 2) * 0.03 * w;
    }

    // tail: a wave travelling from the root to the tip — lazy when calm, lashing when cross
    const e = this.tailEnergy, sp = 1.5 + e * 8;
    const flick = Math.pow(Math.max(0, Math.sin(t * 0.83 + 1.3)), 14);   // now and then the tip twitches by itself
    for (let k = 1; k <= 5; k++) {
      const b = R['tail' + k], a = (0.02 + 0.028 * k) * (1 + e * 3.2);
      b[1] += Math.sin(t * sp - k * 0.75) * a + (k >= 4 ? flick * 0.22 * (k - 3) : 0);
      b[0] += Math.sin(t * sp * 0.5 - k * 0.6) * a * 0.3;
    }
    R.tail1[1] -= Math.sin(this.walkPhase) * 0.14 * w;                    // counter-sway while walking

    // head follows the finger; idle tilt
    const lookK = lying ? 0.25 : 1;
    R.head[1] += this.lookX * 0.55 * lookK;
    R.head[0] += this.lookY * 0.3 * lookK;
    R.head[2] += Math.sin(t * 0.7) * 0.035 - this.lookX * 0.08 * lookK;
    R.chest[1] += this.lookX * 0.1 * lookK;

    // ears: occasional flick
    if (t > this.earAt) { this.earT = 0; this.earSide = Math.random() < 0.5 ? 1 : -1; this.earAt = t + 2.5 + Math.random() * 5; }
    if (this.earT >= 0) {
      this.earT += dt * 6;
      const f = Math.sin(Math.min(this.earT, 1) * Math.PI) * 0.35;
      (this.earSide > 0 ? R.earL : R.earR)[2] += f * this.earSide;
      if (this.earT >= 1) this.earT = -1;
    }

    // whiskers sway a little, sweep forward when angry
    this.whiskers.forEach((g, i) => {
      const sd = i === 0 ? 1 : -1;
      g.rotation.y = sd * (Math.sin(t * 1.9 + i) * 0.03 - this.eyesNow.angry * 0.2 + w * Math.sin(this.walkPhase * 2) * 0.03);
      g.rotation.z = sd * Math.sin(t * 1.3 + i * 2) * 0.025;
    });

    // blink: a real eyelid coming down — quick to close, a touch slower to open, sometimes twice
    if (t > this.blinkAt && this.eyes.closed < 0.5 && this.eyes.happy < 0.5) {
      this.blinkT = 0;
      this.blinkAt = t + (Math.random() < 0.18 ? 0.34 : 2.4 + Math.random() * 3.8);
    }
    let blink = 0;
    if (this.blinkT >= 0) {
      this.blinkT += dt / 0.2;
      const b = Math.min(this.blinkT, 1);
      blink = b < 0.4 ? b / 0.4 : 1 - (b - 0.4) / 0.6;
      blink = blink * blink * (3 - 2 * blink);
      if (this.blinkT >= 1) this.blinkT = -1;
    }
    // the gaze follows the head's target, plus tiny darting movements so it never sits dead still
    if (t > this.saccadeAt) {
      this.saccade = [(Math.random() - 0.5) * 0.3, (Math.random() - 0.5) * 0.2];
      this.saccadeAt = t + 0.9 + Math.random() * 2.6;
    }
    this.gazeX = ease(this.gazeX, clamp(this.lookX * 0.9 + this.saccade[0], -1, 1), 18);
    this.gazeY = ease(this.gazeY, clamp(this.lookY * 0.9 + this.saccade[1], -1, 1), 18);
    const E = this.eyesNow;
    const shut = Math.max(E.closed, E.happy);
    const upper = Math.max(shut, blink, E.half * 0.55);
    const lower = Math.max(shut, blink, E.angry * 0.2, E.half * 0.12);
    this.eachMaterial((m) => {
      (m.uniforms.uLids.value as THREE.Vector4).set(upper, lower, E.happy, E.angry * (1 - shut));
      (m.uniforms.uGaze.value as THREE.Vector3).set(this.gazeX, this.gazeY, E.pupil);
    });

    // hop / pounce and squash
    let sx = 1, sy = 1, jx = 0;
    if (this.jump >= 0) {
      this.jump += dt * 2.2;
      const j = Math.min(this.jump, 1);
      y += Math.sin(j * Math.PI) * 0.42;
      jx = Math.sin(j * Math.PI) * 0.3 * this.jumpDir;
      R.root[0] += Math.sin(j * Math.PI * 2) * -0.28;
      const land = j > 0.85 ? (j - 0.85) / 0.15 : 0;
      sy *= 1 - Math.sin(land * Math.PI) * 0.1; sx *= 1 + Math.sin(land * Math.PI) * 0.08;
      if (this.jump >= 1) this.jump = -1;
    }
    if (this.squash >= 0) {
      this.squash += dt * 3.2;
      const q = Math.min(this.squash, 1), k = Math.sin(q * Math.PI * 2) * (1 - q);
      sy *= 1 - k * 0.12; sx *= 1 + k * 0.1;
      if (this.squash >= 1) this.squash = -1;
    }
    if (this.shiver > 0) jx += Math.sin(t * 70) * 0.004 * this.shiver;

    for (const b of BONES) this.bones[b].rotation.set(R[b][0], R[b][1], R[b][2]);
    this.bones.root.position.set(this.rest.root.x + jx, this.rest.root.y + y, this.rest.root.z + (p.z ?? 0));
    this.group.rotation.y = this.yaw;
    this.group.scale.set(sx, sy, sx);
  }
}
