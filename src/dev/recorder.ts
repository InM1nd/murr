// Dev only (?debug): records the cat in motion as a strip of frames, so movement can be judged
// from a picture — a single still hides sliding paws and stiff turns. In the console:
//   rec('walk.png', 2, 12)   → 2 s at 12 frames a second, cropped round the cat, saved to .shots/
// The frames are grabbed right after each render (Cat3DView.afterRender), while the canvas
// still holds the picture.

import type { Cat3DView } from '../cat3dview';

/** The crop round the cat, in stage px, and how big one frame is on the sheet. */
const CROP = { w: 220, h: 250 }, CELL = { w: 176, h: 200 }, COLS = 8;

export function attachRecorder(view: Cat3DView) {
  async function rec(name = 'rec.png', seconds = 2, fps = 12): Promise<string> {
    const n = Math.max(1, Math.round(seconds * fps)), rows = Math.ceil(n / COLS);
    const sheet = document.createElement('canvas');
    sheet.width = Math.min(n, COLS) * CELL.w; sheet.height = rows * CELL.h;
    const g = sheet.getContext('2d')!;
    g.fillStyle = '#000'; g.fillRect(0, 0, sheet.width, sheet.height);
    const canvas = view.canvas, scale = canvas.width / 400;          // drawing-buffer px per stage px
    let taken = 0, next = performance.now();
    await new Promise<void>((done) => {
      view.afterRender = () => {
        const now = performance.now();
        if (now < next) return;
        next += 1000 / fps;
        const at = view.catStage();
        const x = (at.x - CROP.w / 2) * scale, y = (at.y - CROP.h * 0.8) * scale;
        g.drawImage(canvas, x, y, CROP.w * scale, CROP.h * scale, (taken % COLS) * CELL.w, Math.floor(taken / COLS) * CELL.h, CELL.w, CELL.h);
        g.fillStyle = '#fff'; g.font = '12px monospace';
        g.fillText(`${taken}`, (taken % COLS) * CELL.w + 4, Math.floor(taken / COLS) * CELL.h + 14);
        if (++taken >= n) { view.afterRender = null; done(); }
      };
    });
    const blob = await new Promise<Blob | null>((r) => sheet.toBlob(r, 'image/png'));
    await fetch('/__shot?name=' + encodeURIComponent(name), { method: 'POST', body: blob });
    return name;
  }
  /**
   * How fast the paws that are on the floor slide over it (cat units / s) while the cat walks
   * across the room: median and the worst tenth. 0 is perfect; the cat itself walks at 2.
   */
  async function slide(ms = 1200): Promise<{ median: number; p90: number; samples: number; lowest: number }> {
    const c = view.cat, legs = ['flP', 'frP', 'hlP', 'hrP'], p = new (c.bones.root.position.constructor as new () => import('three').Vector3)();
    const prev: Record<string, { x: number; y: number; z: number }> = {}, speeds: number[] = [];
    let lowest = Infinity, last = performance.now();
    const t0 = last;
    await new Promise<void>((done) => {
      const tick = () => {
        const now = performance.now(), dt = (now - last) / 1000;
        last = now;
        for (const l of legs) {
          c.bones[l].getWorldPosition(p);
          const q = { x: p.x, y: p.y, z: p.z };
          lowest = Math.min(lowest, q.y);
          if (prev[l] && dt > 0 && q.y < 0.09) speeds.push(Math.hypot(q.x - prev[l].x, q.z - prev[l].z) / dt);
          prev[l] = q;
        }
        if (now - t0 < ms) requestAnimationFrame(tick); else done();
      };
      requestAnimationFrame(tick);
    });
    speeds.sort((a, b) => a - b);
    const at = (f: number) => +(speeds[Math.floor(speeds.length * f)] ?? 0).toFixed(2);
    return { median: at(0.5), p90: at(0.9), samples: speeds.length, lowest: +lowest.toFixed(3) };
  }
  Object.assign(window, { rec, slide });
}
