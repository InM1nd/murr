// Barsik in real 3D.
//
// The cat is built offline (`npm run cat`, models/cat/): the generated mesh repaired, a real
// tail added, the reference pictures baked into one atlas, a skeleton with skin weights and
// the animation clips — all in public/models/cat.glb. At load time:
//   1. SKELETON — the one in cat.glb. A cat.glb without one gets the old skeleton built here
//                 from the body's landmarks (src/cat/rig-fallback.ts), posed by tables.
//   2. ANIMATE  — clips blended by weight (src/cat/clips.ts), with procedural layers on top:
//                 breathing, the tail's sway, ears, looking at the finger, hops and squash.
//   3. DRAW     — the atlas, with the eyes, lids and fur strands drawn by the shader (src/cat/shader.ts).

import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { createClipPlayer, type ClipPlayer } from './cat/clips';
import { EARS, MOUTH_SHUT, mouthAt, SLOW_BLINK, slowBlinkAt, TILT_LENGTH, tiltAt, VOICE_LENGTH, type Ears, type Voice } from './cat/face';
import { createLegs, type Legs } from './cat/motion/legs';
import { delayFor } from './cat/motion/overlap';
import { GAIT_SPEED, type Gait } from './cat/motion/pace';
import { createSecondary } from './cat/motion/secondary';
import { transitionFor } from './cat/motion/transitions';
import { creaseShade, jawMask, nearestValues, weld } from './cat/mesh';
import { BONES, FALLBACK, POSES, type Pose, type PoseName, type Rot } from './cat/poses';
import { fallbackRig } from './cat/rig-fallback';
import { FRAG, VERT } from './cat/shader';

export { POSES, type PoseName };

/**
 * The layer of things that only throw shadows and are not drawn: the cat's light copy stands in
 * for the full cat in the shadow map. The shadow-casting light must see this layer as well as 0.
 */
export const SHADOW_LAYER = 1;

const GAITS: Gait[] = ['walk', 'sneak', 'trot', 'run'];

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
  /** the mouth in the front picture: where the lips part, the half-width to the corners, how far the lip arcs dip */
  mouth?: { u: number; v: number; half: number; dip: number };
  /** about the clips: the speed (units / s) the run was made for */
  clips?: Partial<Record<Gait, { speed: number }>> & { jump?: { air: [number, number] } };
}

/** The skeleton and clips that came in cat.glb. */
interface Rigged { skeleton: THREE.Skeleton; bindMatrix: THREE.Matrix4; clips: THREE.AnimationClip[] }

// the fur, in the cat's units (it is about 2 tall): how deep the coat stands off the skin, how thick one strand is
const FUR_DEPTH = 0.032;
const FUR_STRAND = 0.011;
/** How quickly a transition clip takes over from the current pose, and its landing pose gives way to the exact one (s). */
const TRANS_IN = 0.12, TRANS_OUT = 0.3;
/** How far the jaw drops with the mouth wide open, and the head tips over in a curious tilt (radians). */
const JAW_OPEN = 0.3, TILT = 0.3;
/** The fur stands this much deeper fully fluffed up (× its depth). */
const FLUFF_DEPTH = 0.9;
/** Stroked this long without a break (s), it starts kneading. */
const KNEAD_AFTER = 2.5;
/** A little thing done over a pose comes in and goes out over this long (s). */
const ONCE_EASE = 0.2;
const smooth01 = (v: number) => { const k = clamp(v, 0, 1); return k * k * (3 - 2 * k); };

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

export interface Cat3DOptions { shells?: number; /** plain clay: the shape without its paint (debugging) */ debug?: boolean }

export class Cat3D {
  group = new THREE.Group();
  material!: THREE.ShaderMaterial;
  /** By name; the built skeleton has neck, paws and eight tail bones the fallback lacks. */
  bones: Record<string, THREE.Bone> = {};
  /** Where each bone's joint is at rest, in the cat's space. */
  rest: Record<string, THREE.Vector3> = {};
  height = 2;
  info = { zf: 0, zh: 0, px: 0, zButt: 0, zMin: 0, zMax: 0 };
  /** null: the fallback skeleton, posed by tables. */
  private clips: ClipPlayer | null = null;
  /** Paws on footholds while it stands or walks (built skeleton only), and how much that shows. */
  private legs: Legs | null = null;
  private legsW = 0;
  private secondary = createSecondary();
  /** How fast it moves over the floor, worked out from where it was last frame. */
  private speed = 0;
  private lastPos = new THREE.Vector3();
  private hadPos = false;
  private v1 = new THREE.Vector3();
  private tails: THREE.Bone[] = [];
  private shells: THREE.SkinnedMesh[] = [];
  private whiskers: THREE.Group[] = [];
  private saccade: [number, number] = [0, 0];
  private saccadeAt = 1;
  private gazeX = 0; private gazeY = 0;
  /** How much of each pose shows; they ease towards the current one and add up to one. */
  private mix: Record<string, number> = { stand: 1 };
  /** What the mix eases towards: the pose, or the transition clip carrying the cat to it. */
  private goal = 'stand';
  private trans: { clip: string; t: number; dur: number; lands: PoseName } | null = null;
  /** The speed each gait's clip was made for (cat.json): played at the cat's real speed, its paws do not slide. */
  private gaitSpeed: Record<Gait, number> = { ...GAIT_SPEED };
  private from: Pose = {};
  private to: Pose = {};
  private blend = 1;
  private blendSpeed = 3;
  private t = 0;
  private walk = 0;       // 0..1: how much the cat is on the move (whatever the gait)
  private walkTarget = 0;
  /** How much of the moving is each gait (they ease into one another), and which it is heading for. */
  private gaitMix: Record<Gait, number> = { walk: 1, sneak: 0, trot: 0, run: 0 };
  private gait: Gait = 'walk';
  /**
   * Where in its stride the cat is (0..1), shared by all the gaits' clips, and how fast it is
   * going over the floor. The stride moves on by exactly the ground covered, so a paw that is
   * down stays put at any speed, and gaits easing into one another stay in step.
   */
  private stridePhase = 0; private moveSpeed = 0;
  private walkPhase = 0;
  private lookX = 0; private lookY = 0; private lookTX = 0; private lookTY = 0;
  private yaw = 0; private yawTarget = 0;
  private blinkAt = 2; private blinkT = -1;
  private earAt = 3; private earT = -1; private earSide = 1;
  private jump = -1; private jumpDir = 0;
  /** How long a hop lasts (s; the jump clip's length), and the share of it the cat is off the floor (cat.json). */
  private jumpDur = 1 / 2.2; private jumpAir: [number, number] = [0, 1];
  private squash = -1;
  private atlasFull: THREE.Texture | null = null;
  private atlasHalf: THREE.Texture | null = null;
  /** Targets, eased every frame. half = drowsy lids, pupil = 0.6 (slit) … 1.35 (wide). */
  eyes = { closed: 0, happy: 0, angry: 0, half: 0, pupil: 1 };
  private eyesNow = { closed: 0, happy: 0, angry: 0, half: 0, pupil: 1 };
  tailEnergy = 0.25;      // 0 calm sway … 1 lashing
  shiver = 0;             // purr vibration
  /** How the mood carries the ears, the tail (-1 low … 1 up like a question mark; standing only) and the coat (0 … 1 fluffed up). */
  ears: Ears = 'neutral';
  tailLift = 0;
  fluff = 0;
  private earNow: [number, number] = [0, 0];
  private tailLiftNow = 0; private fluffNow = 0;
  private voice: { kind: Voice; t: number } | null = null;
  private hasMouth = false;
  private squint = 0;
  private slowT = -1;
  private tiltT = -1; private tiltSide = 1;
  /** Being stroked: when the last stroke came, how much the body gives itself to it, how long it has gone on. */
  /** The little thing it is doing over its pose, if any (play). */
  private once: { clip: string; t: number; dur: number } | null = null;
  private strokedAt = -10; private strokeNow = 0; private strokeFor = 0;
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
    // the cat, and its light copy for the fur and the shadow (models/cat/rig.py), if the build made one
    let src: THREE.Mesh | null = null, light: THREE.Mesh | null = null;
    gltf.scene.traverse((o) => {
      if (!(o as THREE.Mesh).isMesh) return;
      if (o.name === 'cat_light') light = o as THREE.Mesh;
      else src ??= o as THREE.Mesh;
    });
    if (!src) throw new Error('no mesh in model');
    const mesh = src as THREE.Mesh | THREE.SkinnedMesh;
    const rigged = 'skeleton' in mesh && mesh.skeleton && gltf.animations.length
      ? { skeleton: mesh.skeleton, bindMatrix: mesh.bindMatrix, clips: gltf.animations }
      : null;
    const cat = new Cat3D();
    cat.build(rigged ? mesh.geometry : mesh.geometry.clone(), info, atlas, opts, rigged, rigged && light ? (light as THREE.Mesh).geometry : null);
    return cat;
  }

  /** Is this the skeleton built in Blender, with its clips? */
  get hasClips() { return this.clips !== null; }

  // ------------------------------------------------------------------ build
  private build(geo: THREE.BufferGeometry, info: CatInfo, atlas: THREE.Texture, opts: Cat3DOptions, rigged: Rigged | null, lightGeo: THREE.BufferGeometry | null = null) {
    // (the normals come with the mesh: recomputing them would crease the shading along the atlas seams)
    geo.computeBoundingBox();
    if (!rigged) { geo.translate(0, -geo.boundingBox!.min.y, 0); geo.computeBoundingBox(); }   // paws on y = 0 (the built cat already stands there)
    const bb = geo.boundingBox!;
    const H = (this.height = info.height);
    const pos = geo.getAttribute('position') as THREE.BufferAttribute;
    const nrm = geo.getAttribute('normal') as THREE.BufferAttribute;
    const n = pos.count;
    const v = new THREE.Vector3();
    const { canon, nbr } = weld(pos.array as Float32Array, geo.getIndex()!.array as ArrayLike<number>);
    const roots: number[] = [];
    for (let i = 0; i < n; i++) if (canon[i] === i) roots.push(i);

    // how far apart the legs stand: the mean |x| of the paws' soles
    const tailMark = geo.getAttribute('_tail') as THREE.BufferAttribute | undefined;
    const tailS = new Float32Array(n).fill(-1);
    if (tailMark) for (let i = 0; i < n; i++) if (tailMark.getX(i) > 0.5) tailS[i] = tailMark.getX(i) - 1;
    let px = 0, pc = 0;
    for (let i = 0; i < n; i++) { v.fromBufferAttribute(pos, i); if (v.y < H * 0.06 && tailS[i] < 0) { px += Math.abs(v.x); pc++; } }
    px /= Math.max(1, pc);
    const { zf, zh, zButt } = info.body;
    this.info = { zf, zh, px, zButt, zMin: bb.min.z, zMax: bb.max.z };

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
        a.fromBufferAttribute(pos, i); b.fromBufferAttribute(pos, j); c.fromBufferAttribute(pos, k);
        area3 += b.sub(a).cross(c.sub(a)).length() / 2;
        areaUV += Math.abs((uv.getX(j) - uv.getX(i)) * (uv.getY(k) - uv.getY(i)) - (uv.getX(k) - uv.getX(i)) * (uv.getY(j) - uv.getY(i))) / 2;
      }
    }
    const uvPerUnit = Math.sqrt(areaUV / Math.max(area3, 1e-6));
    this.atlasFull = atlas;
    this.hasMouth = !!info.mouth;
    this.material = new THREE.ShaderMaterial({
      vertexShader: VERT, fragmentShader: FRAG,
      uniforms: {
        tAtlas: { value: atlas },
        uFront: { value: new THREE.Vector4(info.front.u, info.front.scale, info.front.v1, info.front.cx) },
        uFace: { value: new THREE.Vector4(info.face[0], info.face[1], info.face[2], 0) },
        uEye: { value: info.eyes.map((e) => new THREE.Vector4(e.u, e.v, e.rx, e.ry)) },
        uLid: { value: Array.from({ length: 8 }, (_, k) => new THREE.Vector3(...lid(k))) },
        uLids: { value: new THREE.Vector4(0, 0, 0, 0) }, uGaze: { value: new THREE.Vector3(0, 0, 1) },
        uMouth: { value: info.mouth ? new THREE.Vector4(info.mouth.u, info.mouth.v, info.mouth.half, info.mouth.dip) : new THREE.Vector4(0, 0, 1, 0) },
        uMouthOpen: { value: new THREE.Vector4(0, 0, 0, 0) },
        uHeight: { value: H },
        uShell: { value: 0 }, uShellT: { value: 0 },
        uFurScale: { value: 1 / (FUR_STRAND * uvPerUnit) },
        uTint: { value: new THREE.Color(1, 1, 1) },
        uDebug: { value: opts.debug ? 1 : 0 },
      },
    });

    // ---- skeleton: the built one, or the fallback placed from the landmarks
    let skeleton: THREE.Skeleton, bindMatrix: THREE.Matrix4 | undefined;
    if (rigged) {
      for (const b of rigged.skeleton.bones) this.bones[b.name] = b;
      skeleton = new THREE.Skeleton(rigged.skeleton.bones, rigged.skeleton.boneInverses);
      bindMatrix = rigged.bindMatrix;
    } else {
      const headMask = jawMask(pos.array as Float32Array, nrm.array as Float32Array, { canon, nbr }, H, zf);
      const made = fallbackRig(geo, info, px, { canon, nbr, roots }, tailS, headMask);
      Object.assign(this.bones, made.bones);
      skeleton = new THREE.Skeleton(made.list);
    }
    for (let k = 1; this.bones[`tail${k}`]; k++) this.tails.push(this.bones[`tail${k}`]);

    // ---- depth cue: shade in the creases (neck, between the legs, ear roots); the light copy takes it from the full mesh
    const ao = creaseShade(pos.array as Float32Array, nrm.array as Float32Array, { canon, nbr });
    geo.setAttribute('ao', new THREE.Float32BufferAttribute(ao, 1));
    if (lightGeo) {
      const lp = lightGeo.getAttribute('position') as THREE.BufferAttribute;
      lightGeo.setAttribute('ao', new THREE.Float32BufferAttribute(nearestValues(pos.array as Float32Array, ao, lp.array as Float32Array, 0.03), 1));
    }

    const mesh = new THREE.SkinnedMesh(geo, this.material);
    mesh.add(this.bones.root);
    mesh.bind(skeleton, bindMatrix);
    mesh.frustumCulled = false;
    this.group.add(mesh);
    // the shadow: thrown by the light copy where there is one (on a layer only the light sees), else by the
    // body itself; the fur shells and whiskers throw none
    if (lightGeo) {
      const caster = new THREE.SkinnedMesh(lightGeo, this.material);
      caster.bind(skeleton, mesh.bindMatrix);
      caster.frustumCulled = false;
      caster.castShadow = true;
      caster.layers.set(SHADOW_LAYER);
      this.group.add(caster);
    } else mesh.castShadow = true;
    mesh.updateMatrixWorld(true);
    for (const [name, b] of Object.entries(this.bones)) this.rest[name] = b.getWorldPosition(new THREE.Vector3());
    if (rigged) {
      this.clips = createClipPlayer(rigged.clips, skeleton.bones);
      for (const g of GAITS) this.gaitSpeed[g] = info.clips?.[g]?.speed ?? this.gaitSpeed[g];
      this.jumpDur = this.clips.duration('jump') || this.jumpDur;
      this.jumpAir = info.clips?.jump?.air ?? this.jumpAir;
      this.legs = createLegs(this.group, this.bones, this.rest);
    }

    // ---- whiskers: real ones, thin and tapered, rooted on the muzzle and riding the head bone
    {
      const surfaceZ = (x: number, y: number) => {
        let z = zf;
        for (let i = 0; i < n; i++) { v.fromBufferAttribute(pos, i); if (Math.abs(v.x - x) < 0.04 && Math.abs(v.y - y) < 0.04 && v.z > z) z = v.z; }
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
        const tubes: THREE.BufferGeometry[] = [];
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
          tubes.push(tube);
        }
        g.add(new THREE.Mesh(mergeGeometries(tubes), mat));      // one side's whiskers: one draw
        this.bones.head.add(g);
        this.whiskers.push(g);
      }
    }

    // ---- fur: a few translucent shells give the silhouette a felted fuzz. Fur shows only along the
    // outline, so the shells are the light copy: drawn once per shell, the full mesh would cost the most
    const shells = opts.shells ?? 0;
    for (let s = 1; s <= shells; s++) {
      const m = this.material.clone();
      // clones share textures but need their own shell uniforms
      m.uniforms.uShell = { value: (s / shells) * FUR_DEPTH };
      m.userData.shell = (s / shells) * FUR_DEPTH;        // its depth with the coat lying flat (fluff raises it)
      m.uniforms.uShellT = { value: s / shells };
      m.transparent = true; m.depthWrite = false;
      const sm = new THREE.SkinnedMesh(lightGeo ?? geo, m);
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
  /**
   * Paint with the atlas at full size (2048) or halved (1024, the low tier: a quarter of the
   * video memory). The half-size copy is made from the loaded picture, so nothing more is
   * downloaded; the one not in use is freed from the video memory.
   */
  setAtlasSize(size: 'full' | 'half') {
    const full = this.atlasFull!;
    if (size === 'half' && !this.atlasHalf) {
      const img = full.image as HTMLImageElement | ImageBitmap;
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.floor(img.width / 2)); c.height = Math.max(1, Math.floor(img.height / 2));
      c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
      const t = new THREE.CanvasTexture(c);
      t.colorSpace = full.colorSpace; t.flipY = full.flipY; t.anisotropy = full.anisotropy;
      this.atlasHalf = t;
    }
    const use = size === 'half' ? this.atlasHalf! : full, drop = size === 'half' ? full : this.atlasHalf;
    if (this.material.uniforms.tAtlas.value === use) return;
    this.eachMaterial((m) => { m.uniforms.tAtlas.value = use; });
    drop?.dispose();
  }

  // ------------------------------------------------------------------ control
  setPose(name: PoseName, seconds = 0.6) {
    if (name === this.poseName) return;
    const from = this.poseName;
    this.from = this.current();
    this.to = POSES[FALLBACK[name]];
    this.poseName = name;
    this.blend = 0;
    this.blendSpeed = 1 / Math.max(0.05, seconds);
    // sitting down, getting up, lying down…: a clip of its own (not while it walks off: the walk covers it)
    this.trans = null;
    const tr = this.clips && this.walkTarget === 0 ? transitionFor(from, name, (c) => this.clips!.has(c)) : null;
    if (tr) {
      this.trans = { clip: tr.clip, t: 0, dur: this.clips!.duration(tr.clip), lands: tr.lands };
      this.clips!.seek(tr.clip, 0);
      this.goal = tr.clip;
      this.blendSpeed = 1 / TRANS_IN;
    } else {
      this.goal = name;
      this.clips?.restart(name);
    }
  }
  /** Where the head turns: -1..1 (left/right from the viewer), -1..1 (up/down). */
  look(nx: number, ny: number) { this.lookTX = clamp(nx, -1, 1); this.lookTY = clamp(ny, -1, 1); }
  /** Turn the whole body (radians, 0 = facing the camera). */
  face(yaw: number) { this.yawTarget = yaw; }
  /** Which way the body faces now (radians). */
  get heading() { return this.yaw; }
  /** Walking (and, with the built skeleton, running instead). */
  /** On the move in this gait at `speed` (units / s), or still (null). Without the built skeleton every gait is the fallback's walk. */
  setGait(gait: Gait | null, speed = 0) {
    this.walkTarget = gait ? 1 : 0;
    this.moveSpeed = gait ? speed : 0;
    if (gait) this.gait = this.clips?.has(gait) ? gait : 'walk';
  }
  hop(dir = 0) { this.jump = 0; this.jumpDir = dir; }
  boop() { this.squash = 0; }
  /**
   * Do a little thing over the pose it is in (a clip made from that pose and back, moves.py ONCE):
   * scratch an ear, shake, dig, bat a toy. Ignored if the cat has no such clip or is on the move.
   */
  play(clip: string) {
    if (this.clips?.has(clip) && this.walk < 0.3 && !this.trans) this.once = { clip, t: 0, dur: this.clips.duration(clip) };
  }
  /** Meow, hiss, yawn, lick…: the mouth (and with it the jaw, the head, the eyes) for that sound. */
  say(voice: Voice) { this.voice = { kind: voice, t: 0 }; }
  /** The slow blink: the cat's way of saying it trusts you. */
  slowBlink() { this.slowT = 0; }
  /** Tip the head over, curious. */
  tilt(side = Math.random() < 0.5 ? -1 : 1) { this.tiltT = 0; this.tiltSide = side; }
  /** A stroke of the hand (call it as the strokes come): the cat leans into it; stroked on and on, it kneads. */
  stroke() { this.strokedAt = this.t; }

  /** The fallback skeleton's pose: the tables blended. */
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

  /**
   * The built skeleton's clip weights: poses (or a transition clip) easing towards the goal,
   * under the walk, the run and a hop. A transition plays through and, at its last frame —
   * which is its landing pose — hands its weight over to that pose with no jump.
   */
  private weights(dt: number, hop: number): Record<string, number> {
    const tr = this.trans;
    if (tr) {
      tr.t += dt;
      this.clips!.seek(tr.clip, tr.t / tr.dur);
      if (tr.t >= tr.dur) {
        this.mix[tr.lands] = (this.mix[tr.lands] ?? 0) + (this.mix[tr.clip] ?? 0);
        delete this.mix[tr.clip];
        this.trans = null;
        // landed on the way somewhere else (lying down, then rolling onto its back): the next leg
        const next = transitionFor(tr.lands, this.poseName, (c) => this.clips!.has(c));
        if (next && next.clip !== tr.clip) {
          this.trans = { clip: next.clip, t: 0, dur: this.clips!.duration(next.clip), lands: next.lands };
          this.clips!.seek(next.clip, 0);
          this.goal = next.clip;
          this.blendSpeed = 1 / TRANS_IN;
        } else {
          this.goal = this.poseName;               // the family pose → the exact one (sit → watch), if they differ
          this.blendSpeed = 1 / TRANS_OUT;
          this.clips!.restart(this.poseName);
        }
      }
    }
    let sum = 0;
    for (const p of new Set([...Object.keys(this.mix), this.goal])) {
      const now = this.mix[p] ?? 0, goal = p === this.goal ? 1 : 0;
      const next = goal > now ? Math.min(goal, now + dt * this.blendSpeed) : Math.max(goal, now - dt * this.blendSpeed);
      if (next > 0) this.mix[p] = next; else delete this.mix[p];
      sum += next;
    }
    // a little thing it does now and then (scratching an ear, a shake): laid over the pose, in and out quickly
    let onceW = 0;
    const once = this.once;
    if (once) {
      once.t += dt;
      this.clips!.seek(once.clip, once.t / once.dur);
      onceW = this.walk > 0.3 || once.t >= once.dur ? 0 : Math.min(1, once.t / ONCE_EASE, (once.dur - once.t) / ONCE_EASE);
      if (onceW <= 0 && once.t > ONCE_EASE) this.once = null;
    }
    const w = this.walk, still = (1 - w) * (1 - hop) * (1 - onceW), out: Record<string, number> = {};
    if (once) out[once.clip] = onceW * (1 - hop);
    for (const [p, k] of Object.entries(this.mix)) out[p] = (k / (sum || 1)) * still;
    // one stride for all the gaits: it moves on by the ground covered over the (mixed) stride length
    let stride = 0, mixed = 0;
    for (const g of GAITS) { stride += this.gaitMix[g] * this.gaitSpeed[g] * this.clips!.duration(g); mixed += this.gaitMix[g]; }
    stride /= mixed || 1;
    if (stride > 1e-3) this.stridePhase = (this.stridePhase + (dt * this.moveSpeed) / stride) % 1;
    for (const g of GAITS) {
      out[g] = w * this.gaitMix[g] * (1 - hop);
      this.clips!.seek(g, this.stridePhase);
    }
    out.jump = hop;
    return out;
  }

  // ------------------------------------------------------------------ frame
  update(dt: number) {
    dt = Math.min(dt, 0.1);
    this.t += dt;
    const t = this.t;
    this.blend = Math.min(1, this.blend + dt * this.blendSpeed);
    const ease = (cur: number, target: number, rate: number) => cur + (target - cur) * (1 - Math.exp(-dt * rate));
    this.walk = ease(this.walk, this.walkTarget, 9);
    // (quickly: two gaits half and half put the paws in between their places, and between those they slide)
    for (const g of GAITS) this.gaitMix[g] = ease(this.gaitMix[g], g === this.gait ? 1 : 0, 12);
    this.lookX = ease(this.lookX, this.lookTX, 7);
    this.lookY = ease(this.lookY, this.lookTY, 7);
    let dy = this.yawTarget - this.yaw;
    dy = Math.atan2(Math.sin(dy), Math.cos(dy));
    // on the spot it turns slower, so its paws can step round (cat/motion/gait.ts); on the move it keeps
    // its body close along the (rounded) path: lagging behind a curve, its paws would be dragged sideways
    this.yaw += dy * (1 - Math.exp(-dt * (this.walk > 0.5 ? 14 : 3.2)));
    for (const k of ['closed', 'happy', 'angry', 'half', 'pupil'] as const) this.eyesNow[k] = ease(this.eyesNow[k], this.eyes[k], k === 'pupil' ? 5 : 10);

    // the procedural layers, as turns added to the bones (radians about x, y, z) and offsets of the body
    const L: Record<string, Rot> = {};
    const turn = (b: string, x: number, y = 0, z = 0) => { const r = (L[b] ??= [0, 0, 0]); r[0] += x; r[1] += y; r[2] += z; };
    let y = 0, jx = 0, sx = 1, sy = 1;
    const lying = this.poseName === 'lie' || this.poseName === 'sleep';
    const w = this.walk;

    // breathing
    const breath = Math.sin(t * (lying ? 1.5 : 2.1));
    turn('chest', breath * 0.012);
    y += breath * 0.006 * (1 - w);

    // tail: a wave travelling from the root to the tip — lazy when calm, lashing when cross
    const e = this.tailEnergy, sp = 1.5 + e * 8, N = this.tails.length;
    const flick = Math.pow(Math.max(0, Math.sin(t * 0.83 + 1.3)), 14);   // now and then the tip twitches by itself
    this.tails.forEach((bone, i) => {
      const k = 1 + (4 * i) / Math.max(1, N - 1), a = (0.02 + 0.028 * k) * (1 + e * 3.2) * (5 / N);
      turn(bone.name, Math.sin(t * sp * 0.5 - k * 0.6) * a * 0.3, Math.sin(t * sp - k * 0.75) * a + (k >= 4 ? flick * 0.22 * (k - 3) * (5 / N) : 0));
    });

    // head follows the finger; idle tilt (the built skeleton shares it between the neck and the head)
    const lookK = lying ? 0.25 : 1;
    const ly = this.lookX * 0.55 * lookK, lx = this.lookY * 0.3 * lookK, lz = Math.sin(t * 0.7) * 0.035 - this.lookX * 0.08 * lookK;
    turn('neck', lx * 0.6, ly * 0.6, lz * 0.5);
    turn('head', lx * 0.4, ly * 0.4, lz * 0.5);
    turn('chest', 0, this.lookX * 0.1 * lookK);

    // ears: occasional flick
    if (t > this.earAt) { this.earT = 0; this.earSide = Math.random() < 0.5 ? 1 : -1; this.earAt = t + 2.5 + Math.random() * 5; }
    if (this.earT >= 0) {
      this.earT += dt * 6;
      const f = Math.sin(Math.min(this.earT, 1) * Math.PI) * 0.35;
      turn(this.earSide > 0 ? 'earL' : 'earR', 0, 0, f * this.earSide);
      if (this.earT >= 1) this.earT = -1;
    }

    // whiskers sway a little, sweep forward when angry
    if (w > 0.001) this.walkPhase += dt * 11;
    this.whiskers.forEach((g, i) => {
      const sd = i === 0 ? 1 : -1;
      g.rotation.y = sd * (Math.sin(t * 1.9 + i) * 0.03 - this.eyesNow.angry * 0.2 + w * Math.sin(this.walkPhase * 2) * 0.03);
      g.rotation.z = sd * Math.sin(t * 1.3 + i * 2) * 0.025;
    });

    this.updateFace(dt, ease, turn);
    this.updateEyes(dt, ease);

    // hop / pounce and squash
    let hop = 0;
    if (this.jump >= 0) {
      this.jump += dt / this.jumpDur;
      const j = Math.min(this.jump, 1);
      // out to the side and back only while all four paws are off the floor, so planted paws never slide
      const [a0, a1] = this.jumpAir, air = clamp((j - a0) / (a1 - a0), 0, 1);
      jx = Math.sin(air * Math.PI) * 0.3 * this.jumpDir;
      hop = Math.min(1, j / 0.12, (1 - j) / 0.12);          // the clip's weight: in and out quickly, so no pose snaps
      if (!this.clips) {
        y += Math.sin(j * Math.PI) * 0.42;
        turn('root', Math.sin(j * Math.PI * 2) * -0.28);
        const land = j > 0.85 ? (j - 0.85) / 0.15 : 0;
        sy *= 1 - Math.sin(land * Math.PI) * 0.1; sx *= 1 + Math.sin(land * Math.PI) * 0.08;
      } else this.clips.seek('jump', j);
      if (this.jump >= 1) this.jump = -1;
    }
    if (this.squash >= 0) {
      this.squash += dt * 3.2;
      const q = Math.min(this.squash, 1), k = Math.sin(q * Math.PI * 2) * (1 - q);
      sy *= 1 - k * 0.12; sx *= 1 + k * 0.1;
      if (this.squash >= 1) this.squash = -1;
    }
    if (this.shiver > 0) jx += Math.sin(t * 70) * 0.004 * this.shiver;

    // follow-through: the head turns ahead, the body leans, tail and ears lag and settle, the weight shifts
    this.group.getWorldPosition(this.v1);
    const moved = this.hadPos && dt > 0 ? Math.hypot(this.v1.x - this.lastPos.x, this.v1.z - this.lastPos.z) / dt : 0;
    this.speed += (moved - this.speed) * (1 - Math.exp(-dt * 10));
    this.lastPos.copy(this.v1); this.hadPos = true;
    this.secondary(L, { dt, yaw: this.yaw, yawTarget: this.yawTarget, speed: this.speed, tails: this.tails.map((b) => b.name), still: lying });

    if (this.clips) this.poseFromClips(dt, hop, L, jx, y);
    else this.poseFromTables(L, jx, y);
    this.group.rotation.y = this.yaw;
    this.group.scale.set(sx, sy, sx);
    // standing (and turning or shuffling on the spot), its paws keep to footholds on the floor; on the move
    // the gaits' clips place them, in step with the body (they were made on the same leg rules)
    const onFeet = this.poseName === 'stand' && !this.trans && !this.once && this.jump < 0 ? 1 - this.walk : 0;
    this.legsW += (onFeet - this.legsW) * (1 - Math.exp(-dt * 8));
    this.legs?.update(dt, this.legsW);
  }

  /** The built skeleton: clips by weight, then the layers' turns on top of them. */
  private poseFromClips(dt: number, hop: number, L: Record<string, Rot>, jx: number, y: number) {
    // the pose being blended in arrives part by part: body first, then chest, head, ears and tail
    this.clips!.apply(this.weights(dt, hop), dt, this.trans ? undefined : { clip: this.goal, delay: delayFor });
    const q = new THREE.Quaternion(), eu = new THREE.Euler();
    for (const [name, r] of Object.entries(L)) {
      const b = this.bones[name];
      if (b) b.quaternion.multiply(q.setFromEuler(eu.set(r[0], r[1], r[2])));
    }
    this.bones.root.position.x += jx;
    this.bones.root.position.y += y;
  }

  /** The fallback skeleton: the pose tables, the procedural walk, the layers' turns added to the angles. */
  private poseFromTables(L: Record<string, Rot>, jx: number, y: number) {
    const p = this.current();
    const R: Record<string, Rot> = {};
    for (const b of BONES) R[b] = [...(p[b] as Rot)] as Rot;
    // the fallback has no neck: its head bone bends where the neck does
    for (const [name, r] of Object.entries(L)) {
      const b = R[name === 'neck' ? 'head' : name];
      if (b) { b[0] += r[0]; b[1] += r[1]; b[2] += r[2]; }
    }
    const w = this.walk;
    y += p.y ?? 0;
    // walk cycle: diagonal pairs of legs, a little bounce and sway
    if (w > 0.001) {
      const ph = this.walkPhase, s = Math.sin(ph), c = Math.sin(ph + Math.PI);
      const A = 0.62 * w;
      R.flU[0] += s * A; R.hrU[0] += s * A; R.frU[0] += c * A; R.hlU[0] += c * A;
      R.flL[0] += Math.max(0, -Math.cos(ph)) * 0.7 * w; R.hrL[0] += Math.max(0, -Math.cos(ph)) * 0.7 * w;
      R.frL[0] += Math.max(0, Math.cos(ph)) * 0.7 * w; R.hlL[0] += Math.max(0, Math.cos(ph)) * 0.7 * w;
      y += Math.abs(Math.sin(ph)) * 0.035 * w;
      R.root[2] += Math.sin(ph) * 0.045 * w;
      R.hips[1] += Math.sin(ph) * 0.09 * w; R.chest[1] -= Math.sin(ph) * 0.07 * w;
      R.head[0] += Math.sin(ph * 2) * 0.03 * w;
      R.tail1[1] -= Math.sin(ph) * 0.14 * w;                    // counter-sway while walking
    }
    for (const b of BONES) this.bones[b].rotation.set(R[b][0], R[b][1], R[b][2]);
    const r = this.rest.root;
    this.bones.root.position.set(r.x + jx, r.y + y, r.z + (p.z ?? 0));
  }

  /**
   * The face (cat/face.ts): the mouth for what it is saying — the jaw drops, the shader draws the
   * opening, the head and eyes join in — the curious tilt; ears, tail and coat as the mood carries them.
   */
  private updateFace(dt: number, ease: (cur: number, target: number, rate: number) => number, turn: (b: string, x: number, y?: number, z?: number) => void) {
    let m = MOUTH_SHUT;
    if (this.voice) {
      this.voice.t += dt;
      m = mouthAt(this.voice.kind, this.voice.t);
      if (this.voice.t >= VOICE_LENGTH[this.voice.kind]) this.voice = null;
    }
    this.squint = m.squint;
    turn('jaw', m.open * JAW_OPEN);
    turn('head', m.head);
    const open = this.hasMouth ? m : MOUTH_SHUT;
    this.eachMaterial((mat) => (mat.uniforms.uMouthOpen.value as THREE.Vector4).set(open.open, open.wide, open.tongue, 0));

    if (this.tiltT >= 0) {
      this.tiltT += dt;
      const k = tiltAt(this.tiltT) * this.tiltSide;
      turn('head', 0, 0, k * TILT);
      turn('neck', 0, 0, k * TILT * 0.25);
      if (this.tiltT >= TILT_LENGTH) this.tiltT = -1;
    }

    const [ex, ez] = EARS[this.ears];
    this.earNow[0] = ease(this.earNow[0], ex, 6); this.earNow[1] = ease(this.earNow[1], ez, 6);
    turn('earL', this.earNow[0], 0, this.earNow[1]);
    turn('earR', this.earNow[0], 0, -this.earNow[1]);

    // the tail up or down with the mood, standing or walking only: sitting or lying, it lies on the floor
    const upright = this.poseName === 'stand' && !this.trans ? 1 : this.walk;
    this.tailLiftNow = ease(this.tailLiftNow, this.tailLift * upright, 3);
    const N = this.tails.length;
    this.tails.forEach((bone, i) => turn(bone.name, this.tailLiftNow * 0.12 * (8 / Math.max(1, N)) * (i >= N - 3 ? 1.6 : 1)));

    // under the hand: the head pushes up into it; standing, the back rises to meet it (the paws stay on their
    // footholds); stroked on and on while sitting or lying, the front paws knead, one and then the other
    const stroked = this.t - this.strokedAt < 0.45;
    this.strokeNow = ease(this.strokeNow, stroked ? 1 : 0, stroked ? 5 : 2.5);
    this.strokeFor = stroked ? this.strokeFor + dt : Math.max(0, this.strokeFor - dt * 2);
    const s = this.strokeNow;
    if (s > 0.001) {
      turn('neck', -0.16 * s);
      turn('head', -0.08 * s);
      const standing = this.poseName === 'stand' && !this.trans ? 1 - this.walk : 0;
      turn('loin', -0.12 * s * standing);
      turn('ribs', 0.1 * s * standing);
      const settled = this.poseName === 'sit' || this.poseName === 'lie' ? 1 : 0;
      const knead = s * settled * smooth01((this.strokeFor - KNEAD_AFTER) / 1);
      if (knead > 0.001) {
        const ph = this.t * 7;
        for (const [leg, off] of [['fl', 0], ['fr', Math.PI]] as const) {
          const up = Math.max(0, Math.sin(ph + off)) * knead;
          // (measured on the sitting cat: the paw comes up about 0.07 and down again on the same spot)
          turn(leg + 'U', -0.6 * up); turn(leg + 'L', 1.2 * up); turn(leg + 'P', -0.3 * up);
        }
      }
    }

    this.fluffNow = ease(this.fluffNow, this.fluff, 4);
    for (const s of this.shells) {
      const mat = s.material as THREE.ShaderMaterial;
      mat.uniforms.uShell.value = (mat.userData.shell as number) * (1 + FLUFF_DEPTH * this.fluffNow);
    }
  }

  /** Blinks, the gaze with its small darting moves, and the lids, handed to the shader. */
  private updateEyes(dt: number, ease: (cur: number, target: number, rate: number) => number) {
    const t = this.t;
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
    if (t > this.saccadeAt) {
      this.saccade = [(Math.random() - 0.5) * 0.3, (Math.random() - 0.5) * 0.2];
      this.saccadeAt = t + 0.9 + Math.random() * 2.6;
    }
    this.gazeX = ease(this.gazeX, clamp(this.lookX * 0.9 + this.saccade[0], -1, 1), 18);
    this.gazeY = ease(this.gazeY, clamp(this.lookY * 0.9 + this.saccade[1], -1, 1), 18);
    let slow = 0;
    if (this.slowT >= 0) {
      this.slowT += dt;
      slow = slowBlinkAt(this.slowT);
      if (this.slowT >= SLOW_BLINK) this.slowT = -1;
    }
    const E = this.eyesNow;
    const shut = Math.max(E.closed, E.happy);
    // (a yawn or a hiss squeezes the eyes; the slow blink closes them slowly almost to the end)
    const upper = Math.max(shut, blink, E.half * 0.55, this.squint, slow * 0.92);
    const lower = Math.max(shut, blink, E.angry * 0.2, E.half * 0.12, this.squint * 0.9, slow * 0.8);
    this.eachMaterial((m) => {
      (m.uniforms.uLids.value as THREE.Vector4).set(upper, lower, E.happy, E.angry * (1 - shut));
      (m.uniforms.uGaze.value as THREE.Vector3).set(this.gazeX, this.gazeY, E.pupil);
    });
  }
}
