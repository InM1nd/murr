import { describe, expect, it } from 'vitest';
import { constantValue, isRest, keepChannel, keptKeys } from './glb-anim.mjs';

describe('thinning the keys', () => {
  it('drops the keys a straight line between their neighbours already gives', () => {
    const times = [0, 1, 2, 3, 4];
    expect(keptKeys(times, [0, 1, 2, 3, 4], 1)).toEqual([0, 4]);
  });

  it('keeps the turning points, and the ends', () => {
    const times = [0, 1, 2, 3, 4];
    expect(keptKeys(times, [0, 1, 2, 1, 0], 1)).toEqual([0, 2, 4]);
    expect(keptKeys([0, 1], [0, 5], 1)).toEqual([0, 1]);
  });

  it('stays within the tolerance on every component', () => {
    const times = [0, 1, 2];
    expect(keptKeys(times, [0, 0, 0.001, 0, 0, 0], 2, 0.0015)).toEqual([0, 2]);
    expect(keptKeys(times, [0, 0, 0.01, 0, 0, 0], 2, 0.0015)).toEqual([0, 1, 2]);
  });
});

describe('channels that do not change', () => {
  it('finds the one value a channel holds all through, or none', () => {
    expect(constantValue(new Float32Array([0, 0, 0.5, 1, 0, 0, 0.5, 1]), 4)).toEqual([0, 0, 0.5, 1]);
    expect(constantValue(new Float32Array([0, 0, 0.5, 1, 0, 0.1, 0.5, 1]), 4)).toBeNull();
  });

  it('knows a rotation at rest', () => {
    expect(isRest([0, 0, 0, 1])).toBe(true);
    expect(isRest([0, 0, 0, -1])).toBe(true);
    expect(isRest([0.1, 0, 0, 0.99])).toBe(false);
  });
});

const json = { nodes: [{ name: 'root' }, { name: 'neck' }] };
const ch = (node, path) => ({ target: { node, path } });

describe('slimming the clips', () => {
  it('keeps every rotation and the root translation', () => {
    expect(keepChannel(json, ch(1, 'rotation'))).toBe(true);
    expect(keepChannel(json, ch(0, 'rotation'))).toBe(true);
    expect(keepChannel(json, ch(0, 'translation'))).toBe(true);
  });

  it('drops scales and the other bones translations: they only ever hold rest values', () => {
    expect(keepChannel(json, ch(1, 'translation'))).toBe(false);
    expect(keepChannel(json, ch(0, 'scale'))).toBe(false);
    expect(keepChannel(json, ch(1, 'scale'))).toBe(false);
  });
});
