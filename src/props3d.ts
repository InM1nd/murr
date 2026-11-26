// The things the cat uses, as real objects in its 3D scene: food bowl, bed, litter box.
// They are built from simple shapes in code (no model files) and share one soft, felted
// surface so they sit next to the plush cat. Sizes are in cat units: the cat is ~2 tall.

import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

/** A grey fibre pattern: tints the colour a little and roughens the surface like felt. */
function feltTexture(): THREE.CanvasTexture {
  const S = 256, c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d')!;
  g.fillStyle = '#e9e9e9';
  g.fillRect(0, 0, S, S);
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 5200; i++) {
    const x = rnd() * S, y = rnd() * S, a = rnd() * Math.PI, l = 3 + rnd() * 7, v = rnd();
    g.strokeStyle = v > 0.5 ? `rgba(255,255,255,${0.1 + rnd() * 0.22})` : `rgba(90,80,70,${0.05 + rnd() * 0.12})`;
    g.lineWidth = 0.6 + rnd() * 0.9;
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

let felt: THREE.CanvasTexture | null = null;
export function soft(color: number, repeat = 3, roughness = 1): THREE.MeshStandardMaterial {
  felt ??= feltTexture();
  const map = felt.clone(); map.repeat.set(repeat, repeat); map.needsUpdate = true;
  return new THREE.MeshStandardMaterial({ color, map, bumpMap: map, bumpScale: 0.6, roughness, metalness: 0 });
}
export function shadows<T extends THREE.Object3D>(o: T): T {
  o.traverse((m) => { if ((m as THREE.Mesh).isMesh) { m.castShadow = true; m.receiveShadow = true; } });
  return o;
}

export interface Bowl { group: THREE.Group; setFill(f: number): void; bounce(): void; update(dt: number): void }
export function makeBowl(): Bowl {
  const group = new THREE.Group();
  // profile of a low ceramic bowl, outside wall up and over the rim, then down the inside
  const pts = [[0, 0], [0.3, 0], [0.365, 0.03], [0.405, 0.19], [0.412, 0.235], [0.39, 0.25], [0.365, 0.225], [0.335, 0.09], [0.0, 0.07]]
    .map(([r, y]) => new THREE.Vector2(r, y));
  const body = new THREE.Mesh(new THREE.LatheGeometry(pts, 56), new THREE.MeshStandardMaterial({ color: 0xf7ecdc, roughness: 0.5 }));
  const band = new THREE.Mesh(new THREE.CylinderGeometry(0.398, 0.378, 0.06, 56, 1, true), new THREE.MeshStandardMaterial({ color: 0xe9875c, roughness: 0.55 }));
  band.position.y = 0.125;
  group.add(body, band);

  // kibble: a heap of little rounded biscuits
  const food = new THREE.Group();
  const heap = new THREE.Mesh(new THREE.SphereGeometry(0.33, 28, 12, 0, Math.PI * 2, 0, Math.PI / 2), soft(0x8f5a34, 2));
  heap.scale.y = 0.28;
  food.add(heap);
  const bit = new THREE.IcosahedronGeometry(0.047, 1);
  const mats = [soft(0x9a6238, 1), soft(0x7f4d2b, 1), soft(0xb0764a, 1)];
  let seed = 3;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 34; i++) {
    const r = Math.sqrt(rnd()) * 0.29, a = rnd() * Math.PI * 2;
    const m = new THREE.Mesh(bit, mats[i % 3]);
    m.position.set(Math.cos(a) * r, 0.33 * 0.28 * Math.sqrt(Math.max(0, 1 - (r / 0.33) ** 2)) + 0.012, Math.sin(a) * r);
    m.scale.set(1, 0.7, 1); m.rotation.set(rnd() * 3, rnd() * 3, rnd() * 3);
    food.add(m);
  }
  group.add(food);
  shadows(group);

  let fill = -1, hop = -1;
  return {
    group,
    setFill(f: number) {
      if (Math.abs(f - fill) < 0.01) return;
      fill = f;
      food.visible = f > 0.02;
      food.position.y = 0.06 + f * 0.1;
      food.scale.set(0.82 + f * 0.18, 0.5 + f * 0.6, 0.82 + f * 0.18);
    },
    bounce() { hop = 0; },
    update(dt: number) {
      if (hop < 0) return;
      hop += dt * 3.2;
      const k = Math.sin(Math.min(hop, 1) * Math.PI * 2) * (1 - Math.min(hop, 1));
      group.scale.set(1 + k * 0.1, 1 - k * 0.14, 1 + k * 0.1);
      if (hop >= 1) { hop = -1; group.scale.set(1, 1, 1); }
    },
  };
}

/**
 * The bowl built in Blender (models/props/bowl.py): same behaviour as the stand-in above.
 * Its kibble is the part named "food", modelled as a full bowl.
 */
export function bowlFromModel(model: THREE.Group): Bowl {
  const group = new THREE.Group();
  group.add(model);
  const food = model.getObjectByName('food');
  let fill = -1, hop = -1;
  return {
    group,
    setFill(f: number) {
      if (!food || Math.abs(f - fill) < 0.01) return;
      fill = f;
      food.visible = f > 0.02;
      food.position.y = -(1 - f) * 0.05;
      food.scale.set(0.86 + f * 0.14, 0.45 + f * 0.55, 0.86 + f * 0.14);
    },
    bounce() { hop = 0; },
    update(dt: number) {
      if (hop < 0) return;
      hop += dt * 3.2;
      const k = Math.sin(Math.min(hop, 1) * Math.PI * 2) * (1 - Math.min(hop, 1));
      group.scale.set(1 + k * 0.1, 1 - k * 0.14, 1 + k * 0.1);
      if (hop >= 1) { hop = -1; group.scale.set(1, 1, 1); }
    },
  };
}

/** A round plush bed: a fat ring with a cushion inside. `lift` is how high the cat lies on it. */
export function makeBed(): { group: THREE.Group; lift: number } {
  const group = new THREE.Group();
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.74, 0.24, 20, 56), soft(0x8fb59a, 6));
  ring.rotation.x = Math.PI / 2; ring.scale.z = 0.8; ring.position.y = 0.19;
  const cushion = new THREE.Mesh(new THREE.SphereGeometry(0.7, 40, 20), soft(0xf4e6cf, 5));
  cushion.scale.y = 0.2; cushion.position.y = 0.1;
  // a stitched seam round the ring
  const seam = new THREE.Mesh(new THREE.TorusGeometry(0.74, 0.012, 6, 72), new THREE.MeshStandardMaterial({ color: 0x6f9a7c, roughness: 1 }));
  seam.rotation.x = Math.PI / 2; seam.position.y = 0.19 + 0.24 * 0.8;
  group.add(ring, cushion, seam);
  return { group: shadows(group), lift: 0.2 };
}

export interface Litter { group: THREE.Group; setDirt(n: number): void }
export function makeLitter(): Litter {
  const group = new THREE.Group();
  const W = 1.3, D = 0.92, Hh = 0.34, T = 0.07;
  const tray = soft(0x86bdb6, 4, 0.8), sandMat = soft(0xe6d2a6, 7);
  const wall = (w: number, d: number, x: number, z: number) => {
    const m = new THREE.Mesh(new RoundedBoxGeometry(w, Hh, d, 3, 0.03), tray);
    m.position.set(x, Hh / 2, z);
    group.add(m);
  };
  wall(W, T, 0, -D / 2 + T / 2); wall(W, T, 0, D / 2 - T / 2);
  wall(T, D, -W / 2 + T / 2, 0); wall(T, D, W / 2 - T / 2, 0);
  const base = new THREE.Mesh(new THREE.BoxGeometry(W - 0.04, 0.04, D - 0.04), tray);
  base.position.y = 0.02;
  const sand = new THREE.Mesh(new THREE.BoxGeometry(W - T * 2 + 0.01, 0.02, D - T * 2 + 0.01, 14, 1, 10), sandMat);
  // a slightly lumpy surface
  const sp = sand.geometry.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < sp.count; i++) if (sp.getY(i) > 0) sp.setY(i, sp.getY(i) + Math.sin(sp.getX(i) * 9.1) * Math.cos(sp.getZ(i) * 11.3) * 0.012);
  sand.geometry.computeVertexNormals();
  sand.position.y = Hh - 0.1;
  group.add(base, sand);
  const dirt: THREE.Mesh[] = [];
  const dm = soft(0x8a6a44, 1);
  [[-0.3, 0.12], [0.22, -0.16], [0.02, 0.2], [0.38, 0.1]].forEach(([x, z], i) => {
    const m = new THREE.Mesh(new THREE.SphereGeometry(0.075 + (i % 2) * 0.02, 12, 8), dm);
    m.scale.y = 0.55; m.position.set(x, Hh - 0.07, z); m.visible = false;
    group.add(m); dirt.push(m);
  });
  shadows(group);
  return { group, setDirt(n: number) { dirt.forEach((m, i) => { m.visible = i < n; }); } };
}

// ---- furniture that only stands there (stand-ins until the real models arrive)

export interface Lamp { group: THREE.Group; setOn(on: boolean): void }
/** A floor lamp: the shade glows when it is on. */
export function makeLamp(): Lamp {
  const group = new THREE.Group();
  const wood = soft(0xb98558, 2, 0.8);
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.34, 0.08, 28), wood);
  base.position.y = 0.04;
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 3.1, 12), wood);
  pole.position.y = 1.6;
  const shadeMat = new THREE.MeshStandardMaterial({ color: 0xfff0d2, roughness: 0.9, emissive: 0xffc46a, emissiveIntensity: 0, side: THREE.DoubleSide });
  const shade = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.52, 0.62, 28, 1, true), shadeMat);
  shade.position.y = 3.3;
  group.add(base, pole, shade);
  shadows(group);
  return { group, setOn(on: boolean) { shadeMat.emissiveIntensity = on ? 0.95 : 0; } };
}

/** A potted plant with a few fat leaves. */
export function makePlant(): THREE.Group {
  const group = new THREE.Group();
  const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.24, 0.5, 24), soft(0xd9825c, 2));
  pot.position.y = 0.25;
  const soil = new THREE.Mesh(new THREE.CylinderGeometry(0.29, 0.29, 0.04, 24), soft(0x6b4a34, 2));
  soil.position.y = 0.49;
  group.add(pot, soil);
  const leaf = new THREE.SphereGeometry(0.26, 14, 10), greens = [soft(0x7fb07a, 2), soft(0x6a9c70, 2), soft(0x93c48a, 2)];
  [[0, 1.0, 0, 1.25], [0.22, 0.78, 0.1, 1], [-0.24, 0.84, -0.06, 1.05], [0.06, 1.42, -0.08, 0.95], [-0.12, 1.2, 0.16, 0.85], [0.2, 1.18, -0.16, 0.8]].forEach(([x, y, z, s], i) => {
    const m = new THREE.Mesh(leaf, greens[i % 3]);
    m.position.set(x, y, z); m.scale.set(s * 0.8, s * 1.25, s * 0.8); m.rotation.z = x * 1.6;
    group.add(m);
  });
  return shadows(group);
}

/** A scratching post (stand-in): a soft square base, a rope-wound pole, a round pad on top. */
export function makePost(): THREE.Group {
  const group = new THREE.Group();
  const base = new THREE.Mesh(new RoundedBoxGeometry(1.0, 0.16, 1.0, 3, 0.06), soft(0xcfa27a, 2));
  base.position.y = 0.08;
  // the rope: a darker pole with lighter rings round it
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 2.0, 20), soft(0xc79a62, 4));
  pole.position.y = 1.16;
  group.add(base, pole);
  const ring = new THREE.TorusGeometry(0.175, 0.025, 6, 20), rope = soft(0xe2c08e, 2);
  for (let y = 0.3; y < 2.1; y += 0.075) {
    const r = new THREE.Mesh(ring, rope);
    r.rotation.x = Math.PI / 2; r.position.y = y;
    group.add(r);
  }
  const pad = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.14, 24), soft(0xcfa27a, 2));
  pad.position.y = 2.2;
  group.add(pad);
  return shadows(group);
}

/** A basket of toys (stand-in): a low woven basket, a ball of yarn and a felt mouse. */
export function makeToys(): THREE.Group {
  const group = new THREE.Group();
  const basket = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.32, 0.26, 20, 1, true), soft(0xb98558, 3, 0.9));
  basket.position.y = 0.13;
  basket.material.side = THREE.DoubleSide;
  const bottom = new THREE.Mesh(new THREE.CircleGeometry(0.32, 20), soft(0xa77447, 2));
  bottom.rotation.x = -Math.PI / 2; bottom.position.y = 0.02;
  const yarn = new THREE.Mesh(new THREE.SphereGeometry(0.17, 16, 12), soft(0xe96b8f, 3));
  yarn.position.set(-0.08, 0.27, 0.02);
  const mouse = new THREE.Mesh(new THREE.SphereGeometry(0.1, 12, 8), soft(0x9aa0a6, 2));
  mouse.scale.set(1, 0.8, 1.5); mouse.position.set(0.16, 0.24, 0.08);
  group.add(basket, bottom, yarn, mouse);
  return shadows(group);
}

/** A wall shelf with a row of books and a little pot. Its back is at z = 0. */
export function makeShelf(): THREE.Group {
  const group = new THREE.Group();
  const board = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.08, 0.34), soft(0xb98558, 2, 0.8));
  board.position.z = 0.17;
  group.add(board);
  let x = -0.62;
  for (const [w, h, color] of [[0.13, 0.5, 0xe9875c], [0.1, 0.42, 0x86bdb6], [0.14, 0.56, 0xf6c04a], [0.11, 0.46, 0xa78be6], [0.12, 0.38, 0xf58aa6]] as const) {
    const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.24), soft(color, 1));
    b.position.set(x + w / 2, 0.04 + h / 2, 0.17);
    group.add(b);
    x += w + 0.015;
  }
  const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.08, 0.16, 16), soft(0xf8ecdc, 1));
  pot.position.set(0.5, 0.12, 0.17);
  const sprout = new THREE.Mesh(new THREE.SphereGeometry(0.11, 12, 8), soft(0x7fb07a, 1));
  sprout.position.set(0.5, 0.28, 0.17); sprout.scale.y = 1.3;
  group.add(pot, sprout);
  return shadows(group);
}

/** A framed picture of a cat's silhouette. Its back is at z = 0. */
export function makePicture(): THREE.Group {
  const group = new THREE.Group();
  const frame = new THREE.Mesh(new THREE.BoxGeometry(0.95, 1.1, 0.07), soft(0x9a6a45, 2, 0.8));
  frame.position.z = 0.035;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  g.fillStyle = '#fbf0df'; g.fillRect(0, 0, 128, 128);
  g.fillStyle = '#e9875c';
  g.beginPath(); g.ellipse(64, 96, 30, 30, 0, 0, Math.PI * 2); g.fill();                      // body
  g.beginPath(); g.arc(64, 54, 22, 0, Math.PI * 2); g.fill();                                  // head
  g.beginPath(); g.moveTo(44, 46); g.lineTo(46, 22); g.lineTo(62, 38); g.fill();               // ears
  g.beginPath(); g.moveTo(84, 46); g.lineTo(82, 22); g.lineTo(66, 38); g.fill();
  const art = new THREE.CanvasTexture(c);
  art.colorSpace = THREE.SRGBColorSpace;
  const canvasMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.75, 0.9), new THREE.MeshStandardMaterial({ map: art, roughness: 1 }));
  canvasMesh.position.z = 0.072;
  group.add(frame, canvasMesh);
  return shadows(group);
}

/** A round rug: flat on the floor, cream with a coral border and a line of stitches. */
export function makeRug(): THREE.Mesh {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d')!;
  g.fillStyle = '#e9875c'; g.beginPath(); g.arc(128, 128, 126, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#fbf0df'; g.beginPath(); g.arc(128, 128, 108, 0, Math.PI * 2); g.fill();
  g.strokeStyle = 'rgba(200,110,70,.75)'; g.lineWidth = 2.5; g.setLineDash([9, 7]);
  g.beginPath(); g.arc(128, 128, 96, 0, Math.PI * 2); g.stroke();
  g.strokeStyle = 'rgba(233,135,92,.55)'; g.setLineDash([]); g.lineWidth = 5;
  g.beginPath(); g.arc(128, 128, 50, 0, Math.PI * 2); g.stroke();
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  const rug = new THREE.Mesh(new THREE.CircleGeometry(1.55, 48), new THREE.MeshStandardMaterial({ map, roughness: 1, transparent: true }));
  rug.rotation.x = -Math.PI / 2;
  rug.position.y = 0.008;
  rug.receiveShadow = true;
  return rug;
}
