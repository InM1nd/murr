// The 3D world of the game: one WebGL canvas over the whole stage that holds the room
// (scene/room3d.ts), the furniture standing in its slots (scene/slots.ts), and the cat,
// who walks between them along paths that go round the furniture (scene/nav.ts).
// It is the cat's body for its own activities (src/cat/activity.ts): they say where to go
// and how to hold itself; game moods give the face, and the pose while the game drives the cat.
// Spec: docs/specs/01-scene.md.

import * as THREE from 'three';
import type { ActLook } from './cat/activity';
import { Cat3D, SHADOW_LAYER, type PoseName } from './cat3d';
import { mergeStatic } from './scene/merge';
import type { Ears, Voice } from './cat/face';
import { bowlFromModel, makeBed, makeBowl, makeLamp, makeLitter, makePicture, makePlant, makePost, makeRug, makeShelf, makeToys, type Bowl, type Lamp, type Litter } from './props3d';
import { findPath, pathLength, pointAlong, smoothPath, type Obstacle, type Pt } from './scene/nav';
import { gaitAt, paceAt, type Gait } from './cat/motion/pace';
import { QualityGovernor, TIERS, type QualitySetting, type Tier } from './scene/quality';
import { propModel } from './scene/props';
import { buildRoom, type Room3D, type Tod } from './scene/room3d';
import { obstaclesOf, ROOM, SLOTS, spotAt, WALKABLE, type SlotId, type Spot } from './scene/slots';
import type { Mood } from './game';

export type { Spot };

// The stage in its own units, and how the 3D floor lines up with it: the cat's home lands
// on HOME, and there one cat unit (the cat is ~2 tall) is UNIT stage pixels — so the
// sitting cat is about a quarter of the stage tall and the room around it is in view.
const SW = 400, SH = 620;
const HOME = { x: 200, y: 540 }, UNIT = 85;
/** The page's touch box for the cat was drawn for a cat this big (stage px per unit). */
const BOX_UNIT = 136;
/** Sent somewhere without being told how, the cat runs when it is a long way, and drops to a walk near the end (units). */
const RUN_FROM = 2.6, RUN_UNTIL = 0.8;
/** On the move the body faces this far along the path (units); setting off further round than TURN_FIRST (radians), it turns on the spot first. */
const LOOK_AHEAD = 0.45, TURN_FIRST = 0.7;
/** The little moves of an activity's pose come every MOVE_EVERY seconds (random in the range), once it has held the pose MOVE_SETTLE s. */
const MOVE_EVERY = [3, 8], MOVE_SETTLE = 1.6;
/** The care things a tap can use, how tall each is (cat units), and the smallest touch area (stage px). */
export type TapThing = 'bowl' | 'litter' | 'bed' | 'lamp';
const TAP_THINGS: TapThing[] = ['bowl', 'litter', 'bed', 'lamp'];
const TAP_HEIGHT: Record<TapThing, number> = { bowl: 0.45, litter: 0.6, bed: 0.5, lamp: 3.65 };
const TAP_MIN = 56;
/** The "in arms" close-up: how far the camera stands from the cat, and how high it looks (cat units). */
const CLOSE_DIST = 4.2, CLOSE_LOOK_Y = 1.05;

/**
 * How each mood shows. tail: how lively the tail's sway is; tailUp: carried up like a question
 * mark (1) or low (-1), standing or walking; ears: how they sit on top of the pose (the angry pose
 * flattens them itself); fluff: the coat standing up.
 */
interface MoodLook { pose: PoseName; closed?: number; happy?: number; angry?: number; half?: number; pupil?: number; tail: number; tailUp?: number; ears?: Ears; fluff?: number; yaw?: number; lookY?: number; shiver?: number }
const LOOKS: Record<Mood, MoodLook> = {
  calm: { pose: 'sit', tail: 0.2, tailUp: 0.35 },
  hungry: { pose: 'sit', tail: 0.5, tailUp: 0.7, ears: 'alert', lookY: -0.7, pupil: 1.2 },
  // side-on, to look bigger; the pose turns the head back to the player
  angry: { pose: 'angry', angry: 1, tail: 1, fluff: 1, pupil: 0.62, yaw: 1.05 },
  purr: { pose: 'sit', happy: 1, tail: 0.12, tailUp: 0.6, ears: 'relaxed', shiver: 1, lookY: -0.25 },
  eat: { pose: 'eat', happy: 1, tail: 0.3 },
  play: { pose: 'bow', tail: 0.85, tailUp: 0.4, ears: 'alert', pupil: 1.32 },
  sleep: { pose: 'sleep', closed: 1, tail: 0, yaw: -0.95 },
  sleepy: { pose: 'sit', tail: 0.08, tailUp: -0.2, ears: 'droop', lookY: 0.55, half: 1, pupil: 0.9 },
};
const REST_YAW = 0.2;   // sitting, the cat is turned a touch to one side: nicer than dead-on

/** A soft round patch, dark in the middle and fading out. */
function blobTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(32, 32, 2, 32, 32, 32);
  grad.addColorStop(0, 'rgba(53, 22, 10, 0.5)');
  grad.addColorStop(0.6, 'rgba(53, 22, 10, 0.22)');
  grad.addColorStop(1, 'rgba(53, 22, 10, 0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

export class Cat3DView {
  canvas = document.createElement('canvas');
  cat!: Cat3D;
  ready = false;
  private renderer!: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(48, SW / SH, 0.5, 80);
  private sun = new THREE.DirectionalLight(0xfff0dc, 2.2);
  private sky = new THREE.HemisphereLight(0xfff6ea, 0xe0a878, 1.9);
  private room!: Room3D;
  private bowl: Bowl | null = null;
  private litter: Litter | null = null;
  private lamp: Lamp | null = null;
  /** What stands in the slots right now, and the object of the save it was built from. */
  private furniture = new THREE.Group();
  private furnished: unknown = null;
  /** What stands in each slot now (for taps on things). */
  private slots: Readonly<Record<string, string | null | undefined>> = {};
  private obstacles: Obstacle[] = [];
  private bedLift = 0;
  private mood: Mood = 'calm';
  private pos = new THREE.Vector3();
  private target: Pt = spotAt('home');
  private path: Pt[] = [];
  private placed = false;
  /** What the cat's own activity asks of the body (src/cat/activity.ts); null: the mood decides. */
  private actLook: ActLook | null = null;
  /** The way the cat last walked, for poses that keep it. */
  private walkYaw = REST_YAW;
  private running = false;
  /** How it was told to go (null: it chooses), and how fast it is going now (units / s). */
  private told: Gait | null = null;
  private speedNow = 0;
  /** When the next hop comes while the activity asks for hops (playing with a toy), s of the frame clock. */
  private nextHop = 0;
  /** When the next little move comes (s of the frame clock), and since when the cat has stood still in its pose. */
  private nextMove = 0; private settledAt = 0;
  private clock = 0;
  /** The room camera, and how far it has moved into the close-up (0 room … 1 close-up). */
  private roomPos = new THREE.Vector3();
  private roomLook = new THREE.Vector3();
  private closeK = 0;
  private closeTarget = 0;
  /** ?debug: the path drawn on the floor. */
  private pathLine: THREE.Line | null = null;
  private lift = 0;
  private playYaw: number | null = null;
  private pixel = 0;
  private lightKey = '';
  /** Decides how much the scene may cost; phones start in the middle, desktops at the top. */
  private quality = new QualityGovernor(matchMedia('(pointer: coarse)').matches ? 'mid' : 'high');
  /** Soft dark patches under things: stand in for real shadows on the low tier. */
  private blobMap = blobTexture();
  private blobs = new THREE.Group();
  private catBlob!: THREE.Mesh;
  /** Room lights are off: pupils go wide. */
  dark = false;
  /** ?debug: called right after each frame is drawn, while the picture is still in the canvas (src/dev/recorder.ts). */
  afterRender: (() => void) | null = null;
  private debug = new URLSearchParams(location.search).has('debug');
  private v = new THREE.Vector3();
  private lookN: [number, number] = [0, 0];

  constructor(private host: HTMLElement) {
    this.canvas.className = 'cat-3d';
    Object.assign(this.canvas.style, { left: '0', top: '0', width: `${SW}px`, height: `${SH}px` });
    this.aimCamera();
    this.roomPos.copy(this.camera.position);
  }

  /** Point the camera so the home spot and the cat's size match the stage. */
  private aimCamera() {
    const cam = this.camera;
    cam.position.set(0, 4.4, 8);
    let ty = 1.2;
    for (let i = 0; i < 60; i++) {
      cam.lookAt(0, ty, -1); cam.updateProjectionMatrix(); cam.updateMatrixWorld();
      const o = this.toStage(this.v.set(0, 0, 0)), u = this.toStage(this.v.set(0, 1, 0));
      ty += (HOME.y - o.y) * 0.01;
      cam.fov *= 1 + ((o.y - u.y) / UNIT - 1) * 0.5;
    }
    this.roomLook.set(0, ty, -1);
  }

  /** "In arms": the camera comes in close to the cat (true) or goes back to the room (false). */
  setCloseUp(on: boolean) { this.closeTarget = on ? 1 : 0; }
  get closeUp() { return this.closeTarget > 0; }
  /** Move the camera between the room and the close-up of the cat, by how far the move has come. */
  private placeCamera(dt: number) {
    const k0 = this.closeK;
    this.closeK += (this.closeTarget - this.closeK) * (1 - Math.exp(-dt * 4));
    if (Math.abs(this.closeK - this.closeTarget) < 1e-3) this.closeK = this.closeTarget;
    if (this.closeK === 0 && k0 === 0) return;
    const k = this.closeK * this.closeK * (3 - 2 * this.closeK);
    // the close-up looks at the cat's chest from the same side as the room camera, much nearer
    const look = this.v.set(this.pos.x, CLOSE_LOOK_Y, this.pos.z);
    const from = this.roomPos.clone().sub(this.roomLook).normalize().multiplyScalar(CLOSE_DIST).add(look);
    this.camera.position.lerpVectors(this.roomPos, from, k);
    this.camera.lookAt(look.lerp(this.roomLook, 1 - k));
    this.camera.updateMatrixWorld();
  }

  /** Where the ray through a stage point meets the floor plane (it may be off the floor). */
  private floorHit(x: number, y: number): THREE.Vector3 | null {
    const ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2((x / SW) * 2 - 1, 1 - (y / SH) * 2), this.camera);
    return ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), new THREE.Vector3());
  }
  /** The point of the floor under a stage point (where a finger is), kept on the walkable floor. */
  floorAt(x: number, y: number): Pt {
    const p = this.floorHit(x, y) ?? new THREE.Vector3(0, 0, 0);
    return { x: Math.max(WALKABLE.x0, Math.min(WALKABLE.x1, p.x)), z: Math.max(WALKABLE.z0, Math.min(WALKABLE.z1, p.z)) };
  }
  /** The floor point a tap lands on, or null if the tap is on a wall or out of the room. */
  tappedFloor(x: number, y: number): Pt | null {
    const p = this.floorHit(x, y);
    if (!p || Math.abs(p.x) > ROOM.halfWidth || p.z < ROOM.back || p.z > WALKABLE.z1 + 0.6) return null;
    return this.floorAt(x, y);
  }
  /** Where on the stage each care thing in the room is (the middle of its touch area), for highlighting them. */
  thingSpots(): Array<{ id: TapThing; x: number; y: number }> {
    return TAP_THINGS.filter((id) => this.slots[id]).map((id) => {
      const s = SLOTS[id], foot = this.toStage(this.v.set(s.x, 0, s.z)), head = this.toStage(this.v.set(s.x, TAP_HEIGHT[id] / 2, s.z));
      return { id, x: foot.x, y: Math.min(foot.y - 6, head.y) };
    });
  }
  /**
   * The care thing under a stage point, if any: its touch area is the thing's outline on screen,
   * but never smaller than TAP_MIN stage px either way (spec 02), so the small bowl is easy to hit.
   */
  thingAt(x: number, y: number): TapThing | null {
    let best: TapThing | null = null, bestD = Infinity;
    for (const id of TAP_THINGS) {
      if (!this.slots[id]) continue;
      const s = SLOTS[id], foot = this.toStage(this.v.set(s.x, 0, s.z)), head = this.toStage(this.v.set(s.x, TAP_HEIGHT[id], s.z));
      const unit = this.unitAt(s), half = Math.max(TAP_MIN / 2, s.r * unit);
      const top = Math.min(head.y, foot.y - TAP_MIN / 2), bottom = Math.max(foot.y + s.r * unit * 0.4, top + TAP_MIN);
      if (x < foot.x - half || x > foot.x + half || y < top || y > bottom) continue;
      const d = Math.hypot(x - foot.x, y - (top + bottom) / 2);
      if (d < bestD) { bestD = d; best = id; }
    }
    return best;
  }

  /** A point of the 3D scene in stage units. */
  toStage(p: THREE.Vector3): { x: number; y: number } {
    const q = p.clone().project(this.camera);
    return { x: (q.x * 0.5 + 0.5) * SW, y: (1 - (q.y * 0.5 + 0.5)) * SH };
  }
  /** Stage pixels per cat unit at a point on the floor: how big things look there. */
  private unitAt(p: Pt): number {
    return this.toStage(this.v.set(p.x, 0, p.z)).y - this.toStage(this.v.set(p.x, 1, p.z)).y;
  }
  /** Where a thing stands on the stage (for sparkles, crumbs and the like). */
  stageOf(what: SlotId): { x: number; y: number } {
    return this.toStage(this.v.set(SLOTS[what].x, 0, SLOTS[what].z));
  }
  /** Where the cat is on the stage, and how many stage pixels one cat unit is there. */
  catStage(): { x: number; y: number; unit: number } {
    return { ...this.toStage(this.pos), unit: this.unitAt({ x: this.pos.x, z: this.pos.z }) };
  }

  async load(): Promise<boolean> {
    try {
      this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, alpha: true, antialias: true, premultipliedAlpha: true });
      this.renderer.setClearColor(0x000000, 0);
      this.renderer.shadowMap.enabled = true;
      this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      this.cat = await Cat3D.load('/models/', { shells: TIERS.high.fur });
      this.cat.setPose('sit', 0.01);

      // light: one soft key that throws the shadows, and the room's bounce
      const s = this.sun;
      s.castShadow = true;
      Object.assign(s.shadow.camera, { left: -5.5, right: 5.5, top: 6.5, bottom: -6.5, near: 1, far: 30 });
      s.shadow.camera.updateProjectionMatrix();
      s.shadow.camera.layers.enable(SHADOW_LAYER);   // the cat's light copy throws the cat's shadow
      s.shadow.bias = -0.0006; s.shadow.normalBias = 0.03;
      s.target.position.set(0, 0, -2.4);

      this.room = buildRoom();
      this.catBlob = this.blob({ x: 0, z: 0 }, 0.8, 0.6);
      this.scene.add(this.room.group, this.furniture, this.blobs, this.cat.group, s, s.target, this.sky);

      this.host.parentElement!.insertBefore(this.canvas, this.host);
      this.setLight('day', true, 'clear');
      this.applyTier(this.quality.tier);
      this.ready = true;
      return true;
    } catch (err) {
      console.warn('3D cat unavailable, falling back to pictures', err);
      return false;
    }
  }

  private blob(at: Pt, rx: number, rz: number): THREE.Mesh {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.MeshBasicMaterial({ map: this.blobMap, transparent: true, depthWrite: false }));
    m.rotation.x = -Math.PI / 2; m.position.set(at.x, 0.02, at.z); m.scale.set(rx, rz, 1); m.renderOrder = -1;
    this.blobs.add(m);
    return m;
  }

  /**
   * Put into the room what the save says stands in each slot. Cheap to call every frame:
   * it only rebuilds when handed a different object, so whoever changes the furniture
   * must replace `room.slots` rather than edit it in place.
   * (Until real models arrive, each slot has one stand-in whatever the item is.)
   */
  furnish(slots: Readonly<Record<string, string | null | undefined>>) {
    if (!this.ready || slots === this.furnished) return;
    this.furnished = slots;
    this.slots = slots;
    this.furniture.clear();
    for (const b of [...this.blobs.children]) if (b !== this.catBlob) this.blobs.remove(b);
    this.bowl = this.litter = this.lamp = null;
    const put = (id: SlotId, o: THREE.Object3D, size = 1) => {
      const slot = SLOTS[id], h = new THREE.Group();
      h.add(o); h.scale.setScalar(size); h.rotation.y = slot.turn ?? 0;
      h.position.set(slot.x, slot.on === 'wall' ? slot.y ?? 0 : 0, slot.z);
      this.furniture.add(h);
      if (slot.on === 'floor' && slot.r > 0) this.blob(slot, slot.r * 1.25, slot.r * 1.05);
    };
    // stand-ins whose parts never change are baked into a few meshes (scene/merge.ts); bowl, litter and lamp are not
    if (slots.rug) put('rug', mergeStatic(makeRug()));
    // a model built in Blender when there is one, the stand-in until it has loaded (or if it is missing)
    const again = () => { this.furnished = null; };
    if (slots.bowl) {
      const model = propModel('bowl', again);
      put('bowl', (this.bowl = model ? bowlFromModel(model) : makeBowl()).group, model ? 1 : 0.72);
    }
    if (slots.bed) { const bed = makeBed(); put('bed', mergeStatic(bed.group), 0.92); this.bedLift = bed.lift * 0.92; }
    if (slots.litter) put('litter', (this.litter = makeLitter()).group, 0.9);
    if (slots.lamp) put('lamp', (this.lamp = makeLamp()).group);
    if (slots.plant) put('plant', mergeStatic(makePlant()));
    if (slots.tree) put('tree', mergeStatic(makePost()));
    if (slots.toys) put('toys', mergeStatic(makeToys()));
    if (slots.shelf) put('shelf', mergeStatic(makeShelf()));
    if (slots.picture) put('picture', mergeStatic(makePicture()));
    this.obstacles = obstaclesOf(slots);
    this.lightKey = '';                 // the new lamp needs to be told whether it is on
    this.applyTier(this.quality.tier);
  }

  /** The player's graphics setting ('auto' lets the game choose by frame rate). */
  setQuality(setting: QualitySetting) { if (this.quality.set(setting) && this.ready) this.applyTier(this.quality.tier); }
  /** For the debug read-out. */
  qualityInfo() { return { tier: this.quality.tier, fps: Math.round(this.quality.fps) }; }

  private applyTier(tier: Tier) {
    const q = TIERS[tier];
    this.cat.setFur(q.fur);
    this.cat.setAtlasSize(q.atlas);
    const real = q.shadow > 0;
    this.sun.castShadow = real;
    if (real && this.sun.shadow.mapSize.x !== q.shadow) {
      this.sun.shadow.mapSize.set(q.shadow, q.shadow);
      this.sun.shadow.map?.dispose();
      this.sun.shadow.map = null;        // rebuilt at the new size on the next frame
    }
    this.blobs.visible = !real;
    this.pixel = 0;                      // the drawing buffer is resized on the next frame
  }

  /** Keep the drawing buffer sharp for the current on-screen size. */
  private resize(stageScale: number) {
    const px = Math.min(TIERS[this.quality.tier].pixel, Math.min(2, window.devicePixelRatio || 1) * stageScale);
    if (Math.abs(px - this.pixel) < 0.05) return;
    this.pixel = px;
    this.renderer.setSize(Math.round(SW * px), Math.round(SH * px), false);
  }

  setMood(mood: Mood) { this.mood = mood; }

  // ---------- the body the cat's activities drive (Body in src/cat/activity.ts) ----------
  /**
   * Where the cat should be; it goes there on its own, round the furniture, in curves.
   * `how`: true = runs all the way, a gait = goes in that gait; else it walks, and runs a long way.
   */
  goTo(p: Pt, how: boolean | Gait = false) {
    this.told = how === true ? 'run' : how || null;
    if (this.placed && Math.hypot(p.x - this.target.x, p.z - this.target.z) < 1e-3) return;
    this.target = { x: p.x, z: p.z };
    const from = { x: this.pos.x, z: this.pos.z };
    this.path = this.placed ? smoothPath(from, findPath(from, this.target, this.obstacles, WALKABLE), this.obstacles) : [];
    this.drawPath();
  }
  /** Be there at once, without walking. */
  place(p: Pt) {
    this.target = { x: p.x, z: p.z };
    this.pos.set(p.x, 0, p.z);
    this.path = [];
    this.placed = true;
    this.drawPath();
  }
  /** Stop where it is. */
  stop() { this.goTo(this.at); }
  get walking() { return this.path.length > 0; }
  get at(): Pt { return { x: this.pos.x, z: this.pos.z }; }
  act(look: ActLook | null) { this.actLook = look; }

  /** ?debug: show the path the cat is walking as a line on the floor. */
  private drawPath() {
    if (!this.debug || !this.ready) return;
    if (this.pathLine) { this.scene.remove(this.pathLine); this.pathLine.geometry.dispose(); }
    const pts = [this.pos.clone().setY(0.04), ...this.path.map((p) => new THREE.Vector3(p.x, 0.04, p.z))];
    this.pathLine = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: 0x2a7fff }));
    this.scene.add(this.pathLine);
  }
  /** nx, ny in -1..1 relative to the cat (viewer's right / down are positive). */
  look(nx: number, ny: number) { this.lookN = [nx, ny]; }
  /** While playing, the body turns towards the toy (-1..1 across the screen), or null to stop. */
  aimAt(nx: number | null) { this.playYaw = nx === null ? null : nx * 0.9; }
  pounce(dir: number) { this.cat?.hop(dir); }
  boop() { this.cat?.boop(); }
  say(voice: Voice) { if (this.ready) this.cat.say(voice); }
  slowBlink() { if (this.ready) this.cat.slowBlink(); }
  tilt() { if (this.ready) this.cat.tilt(); }
  stroke() { if (this.ready) this.cat.stroke(); }
  setBowl(fill: number) { this.bowl?.setFill(fill); }
  bounceBowl() { this.bowl?.bounce(); }
  /** clean: 0..100, as in the game. */
  setClean(clean: number) { this.litter?.setDirt(Math.ceil((100 - clean) / 22)); }

  /** Time of day, the lamp and the weather: where the light comes from and what is outside. */
  setLight(tod: Tod, lampOn: boolean, weather: 'rain' | 'clear') {
    const key = `${tod}${lampOn}${weather}`;
    if (key === this.lightKey || !this.room) return;
    this.lightKey = key;
    this.room.setScene(tod, weather);
    this.lamp?.setOn(lampOn);
    const byLamp = tod !== 'day' && lampOn;
    // by day the light comes from the window's side of the room, a little in front, so the walls are lit too;
    // in the evening the floor lamp in the back right corner takes over
    if (byLamp) this.sun.position.set(SLOTS.lamp.x + 1.2, 6, SLOTS.lamp.z + 1.5);
    else this.sun.position.set(SLOTS.window.x + 4, 8.5, 1.5);
    this.sun.color.set(byLamp ? 0xffd9a8 : tod === 'day' ? 0xfff0dc : 0xcdd6ff);
    const dim = (tod !== 'day' && !lampOn) || (tod === 'day' && weather === 'rain');
    this.sun.intensity = dim ? 1.0 : 2.2;
    this.sky.intensity = dim ? 1.4 : 1.9;
  }

  update(dt: number, stageScale: number, _catScale: number, twitchy: boolean) {
    if (!this.ready) return;
    const moved = this.quality.frame(dt * 1000);
    if (moved) this.applyTier(moved);
    const cat = this.cat, act = this.actLook;
    // the mood gives the face; the cat's own activity, when it has one, gives the pose and the turn
    const look: MoodLook = act ? { ...LOOKS[this.mood], pose: act.pose, tail: act.tail ?? LOOKS[this.mood].tail } : LOOKS[this.mood];
    if (act?.closed !== undefined) look.closed = act.closed;
    if (act?.happy !== undefined) look.happy = act.happy;

    // walk the path, one leg at a time
    if (!this.placed) { this.pos.set(this.target.x, 0, this.target.z); this.placed = true; }
    // how fast, in which gait: speeding up from a standstill, slowing to arrive (cat/motion/pace.ts). The body
    // faces a point a little way along the path, so it is already turning into a curve as it reaches it;
    // setting off the wrong way round, it first turns where it stands (stepping round on its footholds)
    const here = { x: this.pos.x, z: this.pos.z };
    const ahead = this.path.length ? pathLength(here, this.path) : 0;
    const aim = this.path.length ? pointAlong(here, this.path, LOOK_AHEAD) : null;
    const aimYaw = aim ? Math.atan2(aim.x - here.x, aim.z - here.z) : this.walkYaw;
    const off = Math.atan2(Math.sin(aimYaw - cat.heading), Math.cos(aimYaw - cat.heading));
    const turnFirst = this.path.length > 0 && this.speedNow < 0.3 && Math.abs(off) > TURN_FIRST;
    this.running = this.running ? ahead > RUN_UNTIL : ahead > RUN_FROM;
    const wanted: Gait = !cat.hasClips ? 'walk' : this.told ?? (this.running ? 'run' : 'walk');
    this.speedNow = turnFirst ? 0 : paceAt(this.speedNow, wanted, ahead, dt);
    const gait = gaitAt(wanted, this.speedNow);
    let dx = 0, dz = 0, left = this.speedNow * dt;
    while (this.path.length && left > 0) {
      dx = this.path[0].x - this.pos.x; dz = this.path[0].z - this.pos.z;
      const d = Math.hypot(dx, dz);
      if (d <= left) { this.pos.x = this.path[0].x; this.pos.z = this.path[0].z; this.path.shift(); left -= d; }
      else { this.pos.x += (dx / d) * left; this.pos.z += (dz / d) * left; left = 0; }
    }
    const walking = this.path.length > 0;
    if (this.debug && !walking && this.pathLine) { this.scene.remove(this.pathLine); this.pathLine = null; }
    const inBed = !walking && Math.hypot(this.pos.x - SLOTS.bed.x, this.pos.z - SLOTS.bed.z) < 0.3;
    this.lift += ((inBed ? this.bedLift : 0) - this.lift) * (1 - Math.exp(-dt * 8));
    cat.group.position.set(this.pos.x, this.lift, this.pos.z);

    let yaw = look.yaw ?? REST_YAW;
    const turn = act?.yaw;
    if (walking) yaw = this.walkYaw = aim ? aimYaw : Math.atan2(dx, dz);
    else if (turn === 'keep') yaw = this.walkYaw;
    else if (typeof turn === 'number') yaw = turn;
    else if (turn) yaw = Math.atan2(turn.x - this.pos.x, turn.z - this.pos.z);
    else if (this.mood === 'eat') yaw = Math.atan2(SLOTS.bowl.x - this.pos.x, SLOTS.bowl.z - this.pos.z);
    else if (this.mood === 'play' && this.playYaw !== null) yaw = this.playYaw;
    cat.setGait(walking && !turnFirst ? gait : null, this.speedNow);
    cat.setPose(walking ? 'stand' : look.pose, walking ? 0.25 : 0.55);
    cat.face(yaw);
    cat.eyes.closed = walking ? 0 : look.closed ?? 0;
    cat.eyes.half = walking ? 0 : look.half ?? 0;
    cat.eyes.pupil = this.dark ? 1.35 : look.pupil ?? 1;
    cat.eyes.happy = walking ? 0 : look.happy ?? 0;
    cat.eyes.angry = look.angry ?? 0;
    cat.tailEnergy = twitchy ? 0.9 : look.tail;
    cat.shiver = look.shiver ?? 0;
    // stroked too long it puts its ears out to the sides before it scratches
    cat.ears = twitchy ? 'airplane' : look.ears ?? 'neutral';
    cat.tailLift = look.tailUp ?? 0;
    cat.fluff = look.fluff ?? 0;
    const [lx, ly] = this.lookN;
    cat.look(walking ? 0 : lx, walking ? 0 : ly + (look.lookY ?? 0));
    // playing with a toy: a hop now and then where it stands
    this.clock += dt;
    if (act?.hops && !walking && this.clock > this.nextHop) { cat.hop(0); this.nextHop = this.clock + 1.2 + Math.random() * 1.6; }
    // and the little things it does in the pose now and then (scratching an ear, digging in the box, batting a toy)
    if (act?.moves?.length && !walking && this.clock > this.nextMove) {
      if (this.clock - this.settledAt > MOVE_SETTLE) cat.play(act.moves[Math.floor(Math.random() * act.moves.length)]);
      this.nextMove = this.clock + MOVE_EVERY[0] + Math.random() * (MOVE_EVERY[1] - MOVE_EVERY[0]);
    }
    if (walking || !act?.moves) this.settledAt = this.clock;
    cat.update(dt);
    this.bowl?.update(dt);
    this.catBlob.position.set(this.pos.x, 0.02, this.pos.z);

    this.placeCamera(dt);
    // the (invisible) cat box of the page follows the 3D cat, so touches land on it
    const g = this.catStage(), st = this.host.style;
    st.setProperty('--x', g.x.toFixed(1)); st.setProperty('--y', g.y.toFixed(1)); st.setProperty('--s', (g.unit / BOX_UNIT).toFixed(3));

    this.resize(stageScale);
    this.renderer.render(this.scene, this.camera);
    this.afterRender?.();
  }

  /** Screen position of the cat's head (for hearts, bubbles, Zzz). */
  headClient(): { x: number; y: number; r: number } {
    const r = this.canvas.getBoundingClientRect();
    if (!this.ready) return { x: r.left + r.width / 2, y: r.top + r.height / 3, r: 40 };
    const head = this.cat.bones.head;
    head.updateWorldMatrix(true, false);
    const h = this.v.set(0, this.cat.height * 0.2, 0.12).applyMatrix4(head.matrixWorld).project(this.camera).clone();
    const unit = this.unitAt({ x: this.pos.x, z: this.pos.z });
    return { x: r.left + (h.x * 0.5 + 0.5) * r.width, y: r.top + (1 - (h.y * 0.5 + 0.5)) * r.height, r: unit * 0.45 * (r.width / SW) };
  }
}
