// Shared background removal for generated art (see import-art.mjs, bake-model.mjs).
import sharp from 'sharp';

/**
 * Remove the background by flood-filling from the image border.
 * Two modes, picked from the border colour:
 *  - "studio": neutral grey backdrop with a soft ground shadow (typical 3D render sheet).
 *    The backdrop goes transparent and the ground shadow is kept as a translucent dark
 *    contact shadow, so the cat still sits on the floor in the game.
 *  - "flat": any other flat colour (e.g. green screen) — plain colour-distance key.
 */
export async function cutout(file, opts = {}) {
  let img = sharp(file).ensureAlpha();
  if (opts.extract) img = img.extract(opts.extract);
  const { data, info } = await img.raw().toBuffer({ resolveWithObject: true });
  const { width: W, height: H } = info;
  const N = W * H;

  const border = [];
  for (let x = 0; x < W; x++) border.push(x, (H - 1) * W + x);
  for (let y = 0; y < H; y++) border.push(y * W, y * W + W - 1);
  let transparentEdge = 0;
  for (const i of border) if (data[i * 4 + 3] < 20) transparentEdge++;
  if (transparentEdge / border.length > 0.6) return { data, info, removed: false };

  const ch = [[], [], []];
  for (const i of border) for (let c = 0; c < 3; c++) ch[c].push(data[i * 4 + c]);
  const bg = ch.map((v) => v.sort((p, q) => p - q)[v.length >> 1]);
  const lum = (r, g, b) => 0.299 * r + 0.587 * g + 0.114 * b;
  const bgL = lum(...bg);
  const bgSat = (Math.max(...bg) - Math.min(...bg)) / Math.max(1, Math.max(...bg));
  const studio = bgSat < 0.1 && bgL > 120 && bgL < 245;

  const L = (i) => lum(data[i * 4], data[i * 4 + 1], data[i * 4 + 2]);
  const sat = (i) => { const r = data[i * 4], g = data[i * 4 + 1], b = data[i * 4 + 2]; const mx = Math.max(r, g, b); return (mx - Math.min(r, g, b)) / Math.max(1, mx); };
  const dist = (i) => Math.hypot(data[i * 4] - bg[0], data[i * 4 + 1] - bg[1], data[i * 4 + 2] - bg[2]);
  // "Looks like backdrop or its shadow": not brighter than the backdrop and not strongly coloured.
  const bgLike = studio
    ? (i) => L(i) < bgL + 16 && sat(i) < 0.15 && Math.abs(data[i * 4] - data[i * 4 + 2]) < 26 // neutral: backdrop or its soft shadow
    : (i) => dist(i) < 48;

  const cut = new Uint8Array(N);
  const stack = border.filter(bgLike);
  stack.forEach((i) => (cut[i] = 1));
  while (stack.length) {
    const i = stack.pop();
    const x = i % W, y = (i / W) | 0;
    for (const n of [x > 0 ? i - 1 : -1, x < W - 1 ? i + 1 : -1, y > 0 ? i - W : -1, y < H - 1 ? i + W : -1]) {
      if (n >= 0 && !cut[n] && bgLike(n)) { cut[n] = 1; stack.push(n); }
    }
  }

  // Alpha: 1 inside, feathered over ~2px at the cut edge (box blur of the mask).
  const mask = new Float32Array(N);
  for (let i = 0; i < N; i++) mask[i] = cut[i] ? 0 : 1;
  const blur = (src) => {
    const out = new Float32Array(N);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      let s = 0, n = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const xx = x + dx, yy = y + dy;
        if (xx >= 0 && xx < W && yy >= 0 && yy < H) { s += src[yy * W + xx]; n++; }
      }
      out[y * W + x] = s / n;
    }
    return out;
  };
  const soft = blur(mask);

  for (let i = 0; i < N; i++) {
    const o = i * 4;
    if (!cut[i]) {
      // Foreground: pull the outermost pixel ring in slightly so backdrop fringe doesn't show.
      data[o + 3] = Math.round(255 * Math.min(1, Math.max(0, (soft[i] - 0.34) / 0.5)));
      continue;
    }
    if (studio) {
      // Backdrop → transparent; darker-than-backdrop → translucent warm-dark contact shadow.
      const dark = Math.max(0, (bgL - L(i)) / bgL);
      const a = Math.min(0.55, Math.max(0, dark - 0.03) * 2.6);
      data[o] = 58; data[o + 1] = 26; data[o + 2] = 10;
      data[o + 3] = Math.round(255 * a);
    } else {
      data[o + 3] = 0;
    }
  }
  return { data, info, removed: true, studio };
}

