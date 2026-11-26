import { describe, expect, it } from 'vitest';
import { keepChannel } from './glb-anim.mjs';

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
