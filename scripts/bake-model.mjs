// Prepare the pictures the 3D cat is painted from.
// The raw model from the generator has shape only, so the cat build (models/cat/paint.py)
// paints it by projecting reference renders (front / left / right / back / top) onto it.
// This script turns those renders into projection pictures:
//   - removes the studio backdrop,
//   - bleeds the fur colour outwards so slightly misaligned edges never pick up grey,
//   - crops each picture to the cat so the texture pixels are spent on fur, not backdrop,
//   - erases painted whiskers (the game adds real 3D ones),
//   - finds the eyes in the front view (the game draws eyes and eyelids itself),
//   - records where the cat sits in each picture (barsik.json);
//   - cuts out the picture of a paw sole for the undersides of the paws, if there is one (sole.mjs).
// They go to models/cat/pictures/; run `npm run cat` afterwards to paint the cat again.
//   npm run bake
import sharp from 'sharp';
import fs from 'node:fs';
import { cutout } from './matte.mjs';
import { bakeSole } from './sole.mjs';

const SRC = 'model-src';
const OUT = 'models/cat/pictures';
const SIZE = 1024;
// Set to true only if the source renders have whiskers painted on (the first sheet did).
const ERASE_WHISKERS = false;

fs.mkdirSync(OUT, { recursive: true });

async function bake(input, name) {
  const { data, info } = await cutout(input);
  const { width: W, height: H } = info;
  const N = W * H;
  const lumAt = (i) => 0.299 * data[i * 4] + 0.587 * data[i * 4 + 1] + 0.114 * data[i * 4 + 2];
  const known = new Uint8Array(N);
  for (let i = 0; i < N; i++) {
    // Fully solid, non-shadow pixels are trusted; the feathered fringe gets re-filled.
    known[i] = data[i * 4 + 3] > 235 && !(data[i * 4] === 58 && data[i * 4 + 1] === 26 && data[i * 4 + 2] === 10) ? 1 : 0;
  }
  const bounds = () => {
    let x0 = W, y0 = H, x1 = -1, y1 = -1;
    const rows = new Uint32Array(H), cols = new Uint32Array(W);
    for (let i = 0; i < N; i++) if (known[i]) { rows[(i / W) | 0]++; cols[i % W]++; }
    // Ignore stray specks: a row/column counts once it has a few solid pixels.
    for (let y = 0; y < H; y++) if (rows[y] > 3) { if (y < y0) y0 = y; y1 = y; }
    for (let x = 0; x < W; x++) if (cols[x] > 3) { if (x < x0) x0 = x; x1 = x; }
    return { x0, y0, x1, y1 };
  };
  let { x0, y0, x1, y1 } = bounds();
  if (name !== 'top') {
    // A dark contact shadow under the paws (if the render has one) is not fur.
    for (let y = Math.floor(y1 - (y1 - y0) * 0.14); y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const i = y * W + x;
      if (known[i] && lumAt(i) < 110) known[i] = 0;
    }
    ({ x0, y0, x1, y1 } = bounds());
  }
  const w = x1 - x0 + 1, h = y1 - y0 + 1;

  // ---- landmarks, all in source pixels for now
  const marks = {};
  if (name !== 'top') {
    // Where the paws stand, and where the body ends and the tail begins. The generated mesh
    // is shorter than the drawing, so the game warps side pictures between these points.
    const pawCols = [];
    for (let x = x0; x <= x1; x++) {
      let hit = false;
      for (let y = Math.floor(y1 - h * 0.05); y <= y1 && !hit; y++) hit = !!known[y * W + x];
      pawCols.push(hit);
    }
    const runs = [];
    for (let i = 0, start = -1, gap = 0; i <= pawCols.length; i++) {
      if (i < pawCols.length && pawCols[i]) { if (start < 0) start = i; gap = 0; }
      else if (start >= 0 && (++gap > W / 100 || i === pawCols.length)) { runs.push([start, i - gap]); start = -1; gap = 0; }
    }
    marks.pawsX = runs.filter(([p, q]) => q - p > W / 128).map(([p, q]) => x0 + (p + q) / 2);
    const ext = [];
    for (let x = x0; x <= x1; x++) {
      let top = -1, bot = -1;
      for (let y = y0; y <= y1; y++) if (known[y * W + x]) { if (top < 0) top = y; bot = y; }
      ext.push(top < 0 ? 0 : (bot - top + 1) / h);
    }
    marks.bodyLX = x0 + ext.findIndex((e) => e > 0.42);
    marks.bodyRX = x0 + ext.length - 1 - [...ext].reverse().findIndex((e) => e > 0.42);
  } else {
    // From above: the nose is at the top of the picture, the tail at the bottom. The body
    // ends where the outline narrows to the width of the tail.
    const width = [], mid = [];
    for (let y = y0; y <= y1; y++) {
      let l = -1, r = -1;
      for (let x = x0; x <= x1; x++) if (known[y * W + x]) { if (l < 0) l = x; r = x; }
      width.push(l < 0 ? 0 : r - l + 1);
      mid.push((l + r) / 2);
    }
    const max = Math.max(...width);
    let end = width.length - 1;
    while (end > 0 && width[end] < max * 0.5) end--;
    marks.bodyEndY = y0 + end;
    // The tail itself (the game paints its own tail from this strip): where its middle
    // runs and how wide it is, taken from the middle stretch, away from the rump and the tip.
    const len = width.length - 1 - end;
    const rows = [];
    for (let i = end + Math.round(len * 0.2); i <= end + Math.round(len * 0.7); i++) if (width[i] > 0) rows.push(i);
    const median = (a) => [...a].sort((p, q) => p - q)[Math.floor(a.length / 2)];
    if (rows.length > 4) { marks.tailX = median(rows.map((i) => mid[i])); marks.tailHalf = median(rows.map((i) => width[i])) / 2; }
  }

  // Eyes (front view only): find the two irises (olive green: red ≈ green, little blue).
  let eyesPx;
  if (name === 'front') {
    const green = new Uint8Array(N);
    for (let y = y0; y < y0 + h * 0.6; y++) for (let x = x0; x <= x1; x++) {
      const i = y * W + x, r = data[i * 4], g = data[i * 4 + 1], b = data[i * 4 + 2];
      if (known[i] && Math.abs(r - g) < 28 && b < g * 0.62 && g > 95) green[i] = 1;
    }
    const blobs = [];
    for (let i = 0; i < N; i++) {
      if (!green[i]) continue;
      let area = 0, bx0 = W, bx1 = 0, by0 = H, by1 = 0;
      const st = [i]; green[i] = 0;
      while (st.length) {
        const k = st.pop(), x = k % W, y = (k / W) | 0;
        area++; bx0 = Math.min(bx0, x); bx1 = Math.max(bx1, x); by0 = Math.min(by0, y); by1 = Math.max(by1, y);
        for (const q of [k - 1, k + 1, k - W, k + W]) if (green[q]) { green[q] = 0; st.push(q); }
      }
      blobs.push({ area, cx: (bx0 + bx1) / 2, cy: (by0 + by1) / 2, r: Math.max(bx1 - bx0, by1 - by0) / 2 });
    }
    const two = blobs.sort((p, q) => q.area - p.area).slice(0, 2).sort((p, q) => p.cx - q.cx);
    if (two.length === 2) {
      eyesPx = two.map((e, k) => {
        const inner = k === 0 ? 1 : -1; // the iris sits towards the nose inside the eye
        return { cx: e.cx - inner * 0.4 * e.r, cy: e.cy - 0.06 * e.r, rx: 1.46 * e.r, ry: 1.27 * e.r };
      });
    }
  }

  // Painted whiskers: thin bright lines over coloured fur. Wherever a pixel is clearly
  // brighter and paler than the typical fur around it, replace it with that typical fur.
  if (ERASE_WHISKERS && name !== 'top') {
    const D = Math.max(6, Math.round(W / 150));
    const inEye = (x, y) => (eyesPx ?? []).some((e) => ((x - e.cx) / (e.rx * 1.35)) ** 2 + ((y - e.cy) / (e.ry * 1.35)) ** 2 < 1);
    const lumOf = (r, g, b) => 0.299 * r + 0.587 * g + 0.114 * b;
    const satOf = (r, g, b) => { const mx = Math.max(r, g, b); return (mx - Math.min(r, g, b)) / Math.max(1, mx); };
    const med = (a) => a.sort((p, q) => p - q)[a.length >> 1];
    let removed = 0;
    for (let pass = 0; pass < 2; pass++) {
      const fixes = [];
      for (let y = Math.floor(y0 + h * 0.2); y < y0 + h * 0.62; y++) for (let x = x0 + D; x < x1 - D; x++) {
        const i = y * W + x;
        if (!known[i] || inEye(x, y)) continue;
        const r = data[i * 4], g = data[i * 4 + 1], b = data[i * 4 + 2];
        if (lumOf(r, g, b) < 150) continue;
        const R = [], G = [], B = [];
        for (let dy = -D; dy <= D; dy += 2) for (let dx = -D; dx <= D; dx += 2) {
          const k = (y + dy) * W + x + dx;
          if (known[k]) { R.push(data[k * 4]); G.push(data[k * 4 + 1]); B.push(data[k * 4 + 2]); }
        }
        if (R.length < 12) continue;
        const mr = med(R), mg = med(G), mb = med(B);
        if (satOf(mr, mg, mb) > 0.32 && lumOf(r, g, b) > lumOf(mr, mg, mb) + 13 && satOf(r, g, b) < satOf(mr, mg, mb) - 0.07) fixes.push([i, mr, mg, mb]);
      }
      for (const [i, r, g, b] of fixes) { data[i * 4] = r; data[i * 4 + 1] = g; data[i * 4 + 2] = b; }
      removed += fixes.length;
    }
    marks.whiskerPx = removed;
  }

  // Erode the trusted area a little: fuzzy fur tips are mixed with backdrop grey.
  for (let it = 0; it < Math.round(W / 170); it++) {
    const drop = [];
    for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
      const i = y * W + x;
      if (known[i] && (!known[i - 1] || !known[i + 1] || !known[i - W] || !known[i + W])) drop.push(i);
    }
    for (const i of drop) known[i] = 0;
  }

  // Bleed colours outward ring by ring.
  let frontier = [];
  for (let i = 0; i < N; i++) if (known[i]) frontier.push(i);
  const sum = [0, 0, 0];
  for (const i of frontier) { sum[0] += data[i * 4]; sum[1] += data[i * 4 + 1]; sum[2] += data[i * 4 + 2]; }
  const mean = sum.map((v) => Math.round(v / Math.max(1, frontier.length)));
  for (let pass = 0; pass < W / 11 && frontier.length; pass++) {
    const next = [];
    const pending = new Map();
    for (const i of frontier) {
      const x = i % W, y = (i / W) | 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const xx = x + dx, yy = y + dy;
        if (xx < 0 || xx >= W || yy < 0 || yy >= H) continue;
        const n = yy * W + xx;
        if (known[n]) continue;
        let p = pending.get(n);
        if (!p) { p = [0, 0, 0, 0]; pending.set(n, p); }
        p[0] += data[i * 4]; p[1] += data[i * 4 + 1]; p[2] += data[i * 4 + 2]; p[3]++;
      }
    }
    for (const [n, p] of pending) {
      data[n * 4] = p[0] / p[3]; data[n * 4 + 1] = p[1] / p[3]; data[n * 4 + 2] = p[2] / p[3];
      known[n] = 1; next.push(n);
    }
    frontier = next;
  }
  for (let i = 0; i < N; i++) {
    if (!known[i]) { data[i * 4] = mean[0]; data[i * 4 + 1] = mean[1]; data[i * 4 + 2] = mean[2]; }
    data[i * 4 + 3] = 255;
  }

  // Crop to a square around the cat (with a margin for the colour bleed) and save.
  const side = Math.min(W, H, Math.ceil(Math.max(w, h) * 1.1));
  const left = Math.max(0, Math.min(W - side, Math.round((x0 + x1) / 2 - side / 2)));
  const top = Math.max(0, Math.min(H - side, Math.round((y0 + y1) / 2 - side / 2)));
  await sharp(data, { raw: { width: W, height: H, channels: 4 } }).removeAlpha()
    .extract({ left, top, width: side, height: side }).resize(SIZE, SIZE).sharpen({ sigma: 0.6 })
    .webp({ quality: 94 }).toFile(`${OUT}/tex-${name}.webp`);

  // Everything below is in texture coordinates (0..1, v measured from the top).
  const U = (x) => (x - left) / side, V = (y) => (y - top) / side;
  const out = { u0: U(x0), u1: U(x1 + 1), v0: V(y0), v1: V(y1 + 1), catPx: Math.round((h / side) * SIZE), whiskerPx: marks.whiskerPx ?? 0 };
  if (marks.pawsX) Object.assign(out, { paws: marks.pawsX.map(U), bodyL: U(marks.bodyLX), bodyR: U(marks.bodyRX) });
  if (marks.bodyEndY !== undefined) out.bodyEnd = V(marks.bodyEndY);
  if (marks.tailX !== undefined) out.tail = { u: U(marks.tailX), half: marks.tailHalf / side };
  if (eyesPx) out.eyes = eyesPx.map((e) => ({ u: U(e.cx), v: V(e.cy), rx: e.rx / side, ry: e.ry / side }));
  return out;
}

const views = {};
for (const [file, name] of [['front', 'front'], ['left-side', 'left'], ['right-side', 'right'], ['back', 'back'], ['top', 'top']]) {
  if (!fs.existsSync(`${SRC}/${file}.png`)) { if (name !== 'top') throw new Error(`missing ${SRC}/${file}.png`); continue; }
  views[name] = await bake(`${SRC}/${file}.png`, name);
  const v = views[name];
  console.log(`tex-${name}.webp  cat ${v.catPx}px tall`
    + (v.paws ? `, paws ${v.paws.map((p) => p.toFixed(2)).join('/')}, body ${v.bodyL.toFixed(2)}..${v.bodyR.toFixed(2)}` : '')
    + (v.eyes ? `, eyes ${v.eyes.map((e) => e.u.toFixed(3)).join('/')} r ${v.eyes[0].ry.toFixed(3)}` : '')
    + (v.bodyEnd ? `, body ends ${v.bodyEnd.toFixed(2)}` : '') + (v.tail ? `, tail at ${v.tail.u.toFixed(3)} ± ${v.tail.half.toFixed(3)}` : '') + `, whisker px ${v.whiskerPx}`);
}
for (const old of ['closed', 'happy', 'angry']) fs.rmSync(`${OUT}/tex-front-${old}.webp`, { force: true });
if (!views.top) fs.rmSync(`${OUT}/tex-top.webp`, { force: true });
if (fs.existsSync(`${SRC}/paw-sole.png`)) {
  const aspect = await bakeSole(`${SRC}/paw-sole.png`, `${OUT}/tex-sole.webp`);
  console.log(`tex-sole.webp  sole ${aspect.toFixed(2)} wide to long`);
} else fs.rmSync(`${OUT}/tex-sole.webp`, { force: true });
fs.writeFileSync(`${OUT}/barsik.json`, JSON.stringify({ views }, null, 2) + '\n');
