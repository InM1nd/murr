import { describe, expect, it } from 'vitest';
import { weld } from './mesh';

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
