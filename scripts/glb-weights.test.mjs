import { describe, expect, it } from 'vitest';
import { quantizeWeights } from './glb-weights.mjs';

describe('byte skin weights', () => {
  it('every point adds up to exactly 255', () => {
    const w = new Float32Array([0.333, 0.333, 0.334, 0, 0.7, 0.2, 0.1, 0, 1, 0, 0, 0, 0.26, 0.25, 0.25, 0.24]);
    const q = quantizeWeights(w);
    for (let i = 0; i < q.length; i += 4) expect(q[i] + q[i + 1] + q[i + 2] + q[i + 3]).toBe(255);
  });

  it('keeps each weight within half a step, and the rounding goes to the strongest bone', () => {
    const q = quantizeWeights(new Float32Array([0.5, 0.3, 0.2, 0]));
    // 127.5 → 128, 76.5 → 77, 51: one too many, taken back from the strongest
    expect(Array.from(q)).toEqual([127, 77, 51, 0]);
    expect(Math.abs(q[1] / 255 - 0.3)).toBeLessThan(0.5 / 255 + 1e-9);
  });

  it('weights that do not add up to one are evened out first', () => {
    expect(Array.from(quantizeWeights(new Float32Array([2, 0, 0, 0])))).toEqual([255, 0, 0, 0]);
  });
});
