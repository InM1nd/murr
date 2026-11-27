import { describe, expect, it } from 'vitest';
import { MOUTH_SHUT, mouthAt, slowBlinkAt, tiltAt, VOICE_LENGTH, type Voice } from './face';

const voices = Object.keys(VOICE_LENGTH) as Voice[];

describe('the mouth', () => {
  it('starts and ends shut, whatever it says', () => {
    for (const v of voices) {
      expect(mouthAt(v, 0).open).toBeCloseTo(0);
      expect(mouthAt(v, VOICE_LENGTH[v])).toEqual(MOUTH_SHUT);
      expect(mouthAt(v, VOICE_LENGTH[v] + 1)).toEqual(MOUTH_SHUT);
    }
  });

  it('opens during a meow, most a third of the way in', () => {
    const d = VOICE_LENGTH.beg;
    const peak = mouthAt('beg', d * 0.32).open;
    expect(peak).toBeGreaterThan(0.6);
    expect(mouthAt('beg', d * 0.1).open).toBeLessThan(peak);
    expect(mouthAt('beg', d * 0.8).open).toBeLessThan(peak);
  });

  it('yawns wide with the eyes shut and the head back', () => {
    const m = mouthAt('yawn', VOICE_LENGTH.yawn * 0.5);
    expect(m.open).toBeCloseTo(1);
    expect(m.squint).toBeCloseTo(1);
    expect(m.head).toBeLessThan(-0.25);
  });

  it('bares its teeth wide when it hisses, and puts the tongue out to lick', () => {
    expect(mouthAt('hiss', VOICE_LENGTH.hiss * 0.5).wide).toBe(1);
    expect(mouthAt('hiss', VOICE_LENGTH.hiss * 0.5).open).toBeGreaterThan(0.6);
    expect(mouthAt('lick', VOICE_LENGTH.lick * 0.25).tongue).toBeCloseTo(1);
  });
});

describe('slow blink and tilt', () => {
  it('shut in the middle, open at both ends', () => {
    expect(slowBlinkAt(0)).toBe(0);
    expect(slowBlinkAt(0.66)).toBeCloseTo(1);
    expect(slowBlinkAt(2)).toBe(0);
    expect(tiltAt(0)).toBe(0);
    expect(tiltAt(0.8)).toBeCloseTo(1);
    expect(tiltAt(5)).toBe(0);
  });
});
