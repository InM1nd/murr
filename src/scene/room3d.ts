// The room itself as 3D: floor, back wall and side walls, skirting, and a window with a
// view that changes with the time of day. Wallpaper, planks and the view are painted in
// code for now; real textures replace them later (docs/specs/06-customization.md).

import * as THREE from 'three';
import { mergeStatic } from './merge';
import { ROOM, SLOTS } from './slots';

export type Tod = 'day' | 'eve' | 'night';

function canvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return [c, c.getContext('2d')!];
}
function textureOf(c: HTMLCanvasElement, repeatX = 1, repeatY = 1): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeatX, repeatY);
  t.anisotropy = 4;
  return t;
}
/** A repeatable random sequence: the room looks the same on every launch. */
function seeded(seed: number) { return () => ((seed = (seed * 16807) % 2147483647) / 2147483647); }

/** Short pale and dark strokes: the wool fibres that make a flat colour read as felt. */
function fibres(g: CanvasRenderingContext2D, size: number, count: number, rnd: () => number) {
  for (let i = 0; i < count; i++) {
    const x = rnd() * size, y = rnd() * size, a = rnd() * Math.PI, l = 3 + rnd() * 8;
    g.strokeStyle = rnd() > 0.5 ? `rgba(255,255,255,${0.05 + rnd() * 0.09})` : `rgba(70,35,15,${0.03 + rnd() * 0.06})`;
    g.lineWidth = 0.6 + rnd();
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke();
  }
}

/** Warm planks running towards the viewer, each a slightly different shade. */
function planks(): HTMLCanvasElement {
  const S = 512, [c, g] = canvas(S, S), rnd = seeded(11);
  const W = S / 4;
  for (let i = 0; i < 4; i++) {
    const shift = rnd() * S;
    for (let k = -2; k < 3; k++) {     // from above the top edge: a plank may start anywhere
      const y = shift + k * (S * 0.75), tone = 0.9 + rnd() * 0.2;
      g.fillStyle = `rgb(${Math.round(204 * tone)},${Math.round(128 * tone)},${Math.round(88 * tone)})`;
      g.fillRect(i * W, y, W, S * 0.75);
      g.fillStyle = 'rgba(110,55,30,.2)';
      g.fillRect(i * W, y, W, 2);                       // where two planks meet end to end
    }
    g.fillStyle = 'rgba(110,55,30,.32)';
    g.fillRect(i * W, 0, 2.5, S);                         // the seam between neighbours
    g.fillStyle = 'rgba(255,225,200,.16)';
    g.fillRect(i * W + 2.5, 0, 2, S);
  }
  fibres(g, S, 2600, rnd);
  return c;
}

/** Peach wallpaper with a faint scatter of paw prints. */
function wallpaper(): HTMLCanvasElement {
  const S = 512, [c, g] = canvas(S, S), rnd = seeded(5);
  g.fillStyle = '#f4cba8';
  g.fillRect(0, 0, S, S);
  g.fillStyle = 'rgba(255,240,222,.5)';
  const paw = (x: number, y: number, r: number) => {
    g.beginPath(); g.ellipse(x, y + r * 0.5, r, r * 0.8, 0, 0, Math.PI * 2); g.fill();
    for (const [dx, dy] of [[-1.1, -0.5], [-0.38, -1.1], [0.38, -1.1], [1.1, -0.5]]) { g.beginPath(); g.arc(x + dx * r, y + dy * r, r * 0.36, 0, Math.PI * 2); g.fill(); }
  };
  for (let row = 0; row < 4; row++) for (let col = 0; col < 4; col++) paw(col * 128 + (row % 2 ? 96 : 32), row * 128 + 64, 11);
  fibres(g, S, 3000, rnd);
  return c;
}

/** What is outside the window. */
function view(tod: Tod, rain: boolean): HTMLCanvasElement {
  const W = 256, H = 320, [c, g] = canvas(W, H), rnd = seeded(tod === 'day' ? 3 : tod === 'eve' ? 7 : 13);
  const sky: Record<Tod, [string, string]> = { day: ['#8fd0f5', '#dff3ff'], eve: ['#6a5aa8', '#ffb98a'], night: ['#141a45', '#39417f'] };
  const grad = g.createLinearGradient(0, 0, 0, H);
  const [top, low] = rain ? (tod === 'night' ? ['#1a1e36', '#3a3f5a'] : ['#8c98aa', '#c9d0d8']) : sky[tod];
  grad.addColorStop(0, top); grad.addColorStop(1, low);
  g.fillStyle = grad; g.fillRect(0, 0, W, H);
  if (!rain) {
    if (tod === 'night') {
      g.fillStyle = '#fff';
      for (let i = 0; i < 46; i++) { g.globalAlpha = 0.4 + rnd() * 0.6; g.fillRect(rnd() * W, rnd() * H * 0.7, 1.6, 1.6); }
      g.globalAlpha = 1;
      g.fillStyle = '#fff3c4'; g.beginPath(); g.arc(186, 70, 24, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#1b2150'; g.beginPath(); g.arc(197, 62, 21, 0, Math.PI * 2); g.fill();
    } else {
      g.fillStyle = tod === 'day' ? '#fff6c9' : '#ffd9a0';
      g.beginPath(); g.arc(tod === 'day' ? 190 : 66, tod === 'day' ? 66 : 190, 26, 0, Math.PI * 2); g.fill();
      g.fillStyle = tod === 'day' ? 'rgba(255,255,255,.9)' : 'rgba(255,214,196,.8)';
      for (const [x, y, s] of [[60, 80, 1], [150, 130, 0.8]]) for (const [dx, dy, r] of [[0, 0, 20], [22, 4, 16], [-20, 6, 14], [6, -10, 15]]) { g.beginPath(); g.arc(x + dx * s, y + dy * s, r * s, 0, Math.PI * 2); g.fill(); }
    }
  }
  // roofs of the town, nearer ones darker; windows light up when it gets dark
  const town: Record<Tod, [string, string]> = { day: ['#9db7c9', '#7f9bb3'], eve: ['#8d6f9f', '#5f4b7d'], night: ['#30306a', '#222150'] };
  for (let layer = 0; layer < 2; layer++) {
    g.fillStyle = town[tod][layer];
    for (let x = -10; x < W; ) {
      const w = 26 + rnd() * 34, h = 50 + rnd() * 70 + layer * 16;
      g.fillRect(x, H - h, w, h);
      if (rnd() > 0.5) { g.beginPath(); g.moveTo(x, H - h); g.lineTo(x + w / 2, H - h - 16); g.lineTo(x + w, H - h); g.fill(); }
      if (tod !== 'day') {
        g.fillStyle = 'rgba(255,214,120,.9)';
        for (let wy = H - h + 10; wy < H - 12; wy += 16) for (let wx = x + 6; wx < x + w - 8; wx += 12) if (rnd() > 0.55) g.fillRect(wx, wy, 5, 7);
        g.fillStyle = town[tod][layer];
      }
      x += w + 2;
    }
  }
  if (rain) {
    g.strokeStyle = 'rgba(230,240,255,.55)'; g.lineWidth = 1.4;
    for (let i = 0; i < 70; i++) { const x = rnd() * W, y = rnd() * H; g.beginPath(); g.moveTo(x, y); g.lineTo(x - 5, y + 16); g.stroke(); }
  }
  return c;
}

/** The shape the window throws on the floor: four soft panes of light. */
function lightPatch(): HTMLCanvasElement {
  const [c, g] = canvas(128, 160);
  g.filter = 'blur(5px)';
  g.fillStyle = '#fff';
  for (const [x, y] of [[14, 14], [70, 14], [14, 86], [70, 86]]) g.fillRect(x, y, 44, 60);
  return c;
}

export interface Room3D {
  group: THREE.Group;
  /** Show the time of day and the weather: the view outside and the light it throws in. */
  setScene(tod: Tod, weather: 'rain' | 'clear'): void;
}

export function buildRoom(): Room3D {
  const group = new THREE.Group();
  const { halfWidth: HW, back, front, wallHeight: WH } = ROOM;
  const depth = front - back;

  const floor = new THREE.Mesh(new THREE.PlaneGeometry(HW * 2 + 10, depth + 4), new THREE.MeshStandardMaterial({ map: textureOf(planks(), (HW * 2 + 10) / 2.4, (depth + 4) / 2.4), roughness: 1 }));
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(0, 0, back + (depth + 4) / 2);
  floor.receiveShadow = true;

  const paper = (w: number) => new THREE.MeshStandardMaterial({ map: textureOf(wallpaper(), w / 2.6, WH / 2.6), roughness: 1 });
  const backWall = new THREE.Mesh(new THREE.PlaneGeometry(HW * 2, WH), paper(HW * 2));
  backWall.position.set(0, WH / 2, back);
  const side = (dir: 1 | -1) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(depth, WH), paper(depth));
    m.rotation.y = -dir * Math.PI / 2;
    m.position.set(dir * HW, WH / 2, back + depth / 2);
    return m;
  };
  const walls = [backWall, side(1), side(-1)];
  for (const w of walls) w.receiveShadow = true;

  const cream = new THREE.MeshStandardMaterial({ color: 0xf8ecdc, roughness: 0.9 });
  const skirt = (w: number, d: number, x: number, z: number) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, 0.26, d), cream);
    m.position.set(x, 0.13, z);
    return m;
  };
  // the skirting and the window frame are each baked into one mesh: a draw (and a shadow draw) per bar adds up (merge.ts)
  const skirting = new THREE.Group();
  skirting.add(skirt(HW * 2, 0.08, 0, back + 0.04), skirt(0.08, depth, HW - 0.04, back + depth / 2), skirt(0.08, depth, -HW + 0.04, back + depth / 2));
  group.add(floor, ...walls, mergeStatic(skirting));

  // ---- the window: a frame on the back wall, the view behind the glass, a sill for the cat
  const win = SLOTS.window, WW = 1.9, WHt = 2.6, T = 0.13;
  const views = new Map<string, THREE.CanvasTexture>();
  const viewOf = (tod: Tod, rain: boolean) => {
    const key = `${tod}${rain}`;
    if (!views.has(key)) { const t = textureOf(view(tod, rain)); t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; views.set(key, t); }
    return views.get(key)!;
  };
  const glass = new THREE.Mesh(new THREE.PlaneGeometry(WW, WHt), new THREE.MeshBasicMaterial({ map: viewOf('day', false) }));
  glass.position.set(win.x, win.y!, back + 0.02);
  const bar = (w: number, h: number, x: number, y: number, d = 0.14) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), cream);
    m.position.set(win.x + x, win.y! + y, back + d / 2);
    m.castShadow = true;
    return m;
  };
  const frame = new THREE.Group();
  frame.add(
    bar(WW + T * 2, T, 0, WHt / 2 + T / 2), bar(WW + T * 2, T, 0, -WHt / 2 - T / 2),
    bar(T, WHt, -WW / 2 - T / 2, 0), bar(T, WHt, WW / 2 + T / 2, 0),
    bar(0.07, WHt, 0, 0, 0.09), bar(WW, 0.07, 0, 0.1, 0.09),
    bar(WW + 0.6, 0.1, 0, -WHt / 2 - T - 0.05, 0.5));
  group.add(glass, mergeStatic(frame));

  // ---- daylight lying on the floor in the shape of the window
  const patch = new THREE.Mesh(new THREE.PlaneGeometry(2.3, 3.1), new THREE.MeshBasicMaterial({ map: textureOf(lightPatch()), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 }));
  patch.rotation.set(-Math.PI / 2, 0, 0.32);
  patch.position.set(win.x - 1.25, 0.012, back + 2.5);
  patch.renderOrder = -2;
  group.add(patch);

  return {
    group,
    setScene(tod, weather) {
      const rain = weather === 'rain';
      (glass.material as THREE.MeshBasicMaterial).map = viewOf(tod, rain);
      const m = patch.material as THREE.MeshBasicMaterial;
      m.color.set(tod === 'day' ? 0xfff2d6 : tod === 'eve' ? 0xffc08a : 0xb9c8ff);
      m.opacity = (tod === 'day' ? 0.3 : tod === 'eve' ? 0.24 : 0.1) * (rain ? 0.3 : 1);
    },
  };
}
