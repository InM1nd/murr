import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { bakeSole } from './sole.mjs';

/** A studio-grey picture 400×300 with a cream oval (x 100..299, y 50..249) and a pink pad in its lower half. */
async function picture() {
  const W = 400, H = 300, px = Buffer.alloc(W * H * 3);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const o = (y * W + x) * 3, inOval = ((x - 199.5) / 100) ** 2 + ((y - 149.5) / 100) ** 2 <= 1;
    const pad = ((x - 199.5) / 40) ** 2 + ((y - 190) / 30) ** 2 <= 1;
    const c = pad ? [236, 140, 150] : inOval ? [244, 232, 214] : [191, 191, 191];
    px.set(c, o);
  }
  return sharp(px, { raw: { width: W, height: H, channels: 3 } }).png().toBuffer();
}

describe('paw sole picture', () => {
  it('is cut out of the backdrop and cropped to the sole', async () => {
    const out = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'sole-')), 'tex-sole.webp');
    const aspect = await bakeSole(await picture(), out);
    expect(aspect).toBeCloseTo(1, 1);
    const { data, info } = await sharp(out).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const at = (u, v) => { const i = (Math.round(v * (info.height - 1)) * info.width + Math.round(u * (info.width - 1))) * 4; return [...data.subarray(i, i + 4)]; };
    expect(info.width).toBe(512);
    // the corners are outside the oval: transparent, and not backdrop grey underneath
    const corner = at(0, 0);
    expect(corner[3]).toBe(0);
    expect(corner[0] - corner[2]).toBeGreaterThan(10);
    // the oval touches the edges of the crop and the pad stays where it was
    expect(at(0.5, 0.01)[3]).toBe(255);
    expect(at(0.01, 0.5)[3]).toBe(255);
    const pad = at(0.5, 0.7);
    expect(pad[0] - pad[1]).toBeGreaterThan(60);
  });
});
