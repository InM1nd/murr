import { describe, expect, it } from 'vitest';
import { creaseShade, nearestValues, weld } from './mesh';

describe('nearestValues', () => {
  const from = [0, 0, 0, 1, 0, 0, 0, 1, 0];
  const values = [0.5, 0.7, 0.9];

  it('takes the value of the nearest point', () => {
    expect(Array.from(nearestValues(from, values, [0.9, 0.1, 0, 0.05, 0.8, 0], 0.5))).toEqual([0.7, 0.9].map(Math.fround));
  });

  it('finds a point beyond the next cells of the grid', () => {
    expect(nearestValues(from, values, [5, 0, 0], 0.5)[0]).toBeCloseTo(0.7);
  });
});

describe('creaseShade', () => {
  it('leaves a flat surface unshaded', () => {
    // a flat 3 × 3 grid of points facing up
    const pos: number[] = [], nrm: number[] = [], index: number[] = [];
    for (let y = 0; y < 3; y++) for (let x = 0; x < 3; x++) { pos.push(x, 0, y); nrm.push(0, 1, 0); }
    for (let y = 0; y < 2; y++) for (let x = 0; x < 2; x++) { const i = y * 3 + x; index.push(i, i + 3, i + 1, i + 1, i + 3, i + 4); }
    const ao = creaseShade(pos, nrm, weld(pos, index));
    for (const a of ao) expect(a).toBeCloseTo(1);
  });
});

describe('weld', () => {
  // two triangles sharing an edge, stored as a UV seam would store them: the shared edge twice
  const pos = [0, 0, 0, 1, 0, 0, 0, 1, 0, /* copies of the shared edge: */ 1, 0, 0, 0, 1, 0, 1, 1, 0];
  const index = [0, 1, 2, 3, 5, 4];

  it('treats copies of a point as that point', () => {
    const { canon } = weld(pos, index);
    expect(Array.from(canon)).toEqual([0, 1, 2, 1, 2, 5]);
  });

  it('connects the two sides of a seam', () => {
    const { nbr } = weld(pos, index);
    expect(new Set(nbr[1])).toEqual(new Set([0, 2, 5]));
    expect(new Set(nbr[5])).toEqual(new Set([1, 2]));
    expect(nbr[3]).toEqual([]);
  });
});
