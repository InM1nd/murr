// Import generated art into the game.
//   1. Drop images into art-inbox/ using the names below (png / jpg / webp).
//   2. npm run art
// Cat poses and props get their background removed (if it isn't transparent
// already), trimmed, sized and saved as WebP. Rooms are cropped to 400:620.
// public/art/manifest.json is regenerated from whatever exists.
import sharp from 'sharp';
import fs from 'node:fs';
import path from 'node:path';
import { cutout } from './matte.mjs';

const INBOX = process.env.ART_INBOX || 'art-inbox';
const OUT = 'public/art';
const MOODS = ['calm', 'hungry', 'angry', 'purr', 'eat', 'play', 'sleep', 'sleepy'];
const ROOMS = ['day', 'eve', 'night'];
const PROPS = { 'bowl-full': 'bowlFull', 'bowl-empty': 'bowlEmpty', 'litter-clean': 'litterClean', 'litter-dirty': 'litterDirty', bed: 'bed' };

const CAT_BOX = 536;      // matches the 268px cat element at 2x
const ROOM_W = 800, ROOM_H = 1240;

function findInput(name) {
  for (const ext of ['png', 'webp', 'jpg', 'jpeg']) {
    const p = path.join(INBOX, `${name}.${ext}`);
    if (fs.existsSync(p)) return p;
  }
  return null;
}

async function trimmed(file, opts) {
  const { data, info, removed } = await cutout(file, opts);
  const img = sharp(data, { raw: { width: info.width, height: info.height, channels: 4 } });
  const buf = await img.png().toBuffer();
  const out = await sharp(buf).trim({ threshold: 10 }).png().toBuffer({ resolveWithObject: true });
  return { buf: out.data, w: out.info.width, h: out.info.height, removed };
}

/** Cut out + bounding box of the solid (non-shadow) pixels, used to size and seat the cat. */
async function matte(file) {
  const { data, info, removed } = await cutout(file);
  const { width: W, height: H } = info;
  let x0 = W, y0 = H, x1 = -1, y1 = -1;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (data[(y * W + x) * 4 + 3] > 150) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  }
  const png = await sharp(data, { raw: { width: W, height: H, channels: 4 } }).png().toBuffer();
  return { png, W, H, removed, solid: { left: x0, top: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 } };
}

const manifest = { room: {}, hideProceduralProps: false, cat: {}, props: {} };
const log = [];
fs.mkdirSync(path.join(OUT, 'rooms'), { recursive: true });
fs.mkdirSync(path.join(OUT, 'cat'), { recursive: true });
fs.mkdirSync(path.join(OUT, 'props'), { recursive: true });

for (const r of ROOMS) {
  const f = findInput(`room-${r}`);
  if (!f) continue;
  const rel = `rooms/${r}.webp`;
  await sharp(f).resize(ROOM_W, ROOM_H, { fit: 'cover', position: 'south' }).webp({ quality: 82 }).toFile(path.join(OUT, rel));
  manifest.room[r] = rel;
  log.push(`room  ${r.padEnd(12)} ← ${f}`);
}

for (const m of MOODS) {
  const f = findInput(`cat-${m}`);
  if (!f) continue;
  // Size every pose by its solid body (not its shadow) so the cat keeps one scale,
  // and seat the paws on a fixed baseline with room below for the contact shadow.
  const t = await matte(f);
  const FOOT = CAT_BOX - 16, MAXW = CAT_BOX - 36, MAXH = CAT_BOX - 44;
  const k = Math.min(MAXW / t.solid.w, MAXH / t.solid.h);
  const Wk = Math.round(t.W * k), Hk = Math.round(t.H * k);
  const left = Math.round((CAT_BOX - t.solid.w * k) / 2 - t.solid.left * k);
  const top = Math.round(FOOT - (t.solid.top + t.solid.h) * k);
  const sx = Math.max(0, -left), sy = Math.max(0, -top);
  const cw = Math.min(Wk - sx, CAT_BOX - Math.max(0, left)), chh = Math.min(Hk - sy, CAT_BOX - Math.max(0, top));
  const body = await sharp(t.png).resize(Wk, Hk).extract({ left: sx, top: sy, width: cw, height: chh }).png().toBuffer();
  const rel = `cat/${m}.webp`;
  await sharp({ create: { width: CAT_BOX, height: CAT_BOX, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
    .composite([{ input: body, left: Math.max(0, left), top: Math.max(0, top) }])
    .webp({ quality: 92, alphaQuality: 100 }).toFile(path.join(OUT, rel));
  manifest.cat[m] = rel;
  log.push(`cat   ${m.padEnd(12)} ← ${f}${t.removed ? '  (фон вырезан)' : ''}`);
}

for (const [name, key] of Object.entries(PROPS)) {
  const f = findInput(name);
  if (!f) continue;
  const t = await trimmed(f);
  const rel = `props/${name}.webp`;
  await sharp(t.buf).resize(400, 400, { fit: 'inside' }).webp({ quality: 90, alphaQuality: 100 }).toFile(path.join(OUT, rel));
  manifest.props[key] = rel;
  log.push(`prop  ${name.padEnd(12)} ← ${f}${t.removed ? '  (фон вырезан)' : ''}`);
}

fs.writeFileSync(path.join(OUT, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
console.log(log.length ? log.join('\n') : `В ${INBOX}/ нет подходящих файлов (см. ART-PROMPTS.md).`);
const missing = [...ROOMS.map((r) => `room-${r}`), ...MOODS.map((m) => `cat-${m}`), ...Object.keys(PROPS)].filter((n) => !findInput(n));
if (missing.length) console.log(`\nЕщё нет: ${missing.join(', ')}`);
