// What the cat's face does over time (spec 10, stage B): the mouth for each sound it makes, the
// slow blink, the curious tilt of the head; and how its ears and tail carry a mood. Plain
// functions of time — Cat3D turns them into the jaw bone, the shader's mouth and lids, and extra
// turns of the head, ears and tail.

/** What the cat says or does with its mouth. The meows match the sounds of sound.ts. */
export type Voice = 'short' | 'beg' | 'grumpy' | 'happy' | 'hiss' | 'yawn' | 'lick' | 'blep';

/** How long each lasts (s); the meows as long as their sounds. */
export const VOICE_LENGTH: Record<Voice, number> = {
  short: 0.34, beg: 0.62, grumpy: 0.5, happy: 0.26, hiss: 0.7, yawn: 1.9, lick: 0.9, blep: 1.6,
};

export interface MouthPose {
  /** How far the lips part (0..1); the jaw drops with it. */
  open: number;
  /** 0 = a round "o" (a meow) … 1 = corners drawn back (a yawn, a hiss). */
  wide: number;
  /** How far the tongue comes out past the lips (0..1). */
  tongue: number;
  /** The head tips back (radians about x; negative = nose up), as in a yawn or a hiss. */
  head: number;
  /** The eyes squeeze shut (0..1). */
  squint: number;
}

export const MOUTH_SHUT: MouthPose = { open: 0, wide: 0, tongue: 0, head: 0, squint: 0 };

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const smooth = (a: number, b: number, v: number) => { const t = clamp01((v - a) / (b - a)); return t * t * (3 - 2 * t); };
/** Up from a to b, held, down from c to d (times as shares of the whole). */
const hold = (k: number, a: number, b: number, c: number, d: number) => smooth(a, b, k) * (1 - smooth(c, d, k));

/** A meow: the mouth opens quickly, peaks about a third of the way in, closes as the sound fades. */
function meow(k: number, peak: number, wide: number): MouthPose {
  const env = k < 0.32 ? smooth(0, 0.32, k) : 1 - smooth(0.32, 1, k);
  return { open: peak * env, wide, tongue: 0, head: -0.06 * env, squint: 0 };
}

/** The face at `t` seconds into `voice`. */
export function mouthAt(voice: Voice, t: number): MouthPose {
  const k = clamp01(t / VOICE_LENGTH[voice]);
  if (k >= 1) return MOUTH_SHUT;
  switch (voice) {
    case 'short': return meow(k, 0.5, 0.1);
    case 'beg': return meow(k, 0.7, 0);
    case 'grumpy': return meow(k, 0.38, 0.6);
    case 'happy': return meow(k, 0.34, 0.25);
    case 'hiss': {
      // snaps open wide with the teeth bared, head drawn back, holds, and shuts
      const e = hold(k, 0, 0.12, 0.8, 1);
      return { open: 0.72 * e, wide: 1, tongue: 0, head: -0.14 * e, squint: 0.35 * e };
    }
    case 'yawn': {
      // slowly wide open with the eyes shut and the head tipped back, a moment held, then shut
      const e = hold(k, 0, 0.38, 0.62, 0.9);
      return { open: e, wide: 0.75, tongue: 0, head: -0.32 * hold(k, 0, 0.42, 0.6, 1), squint: hold(k, 0.05, 0.3, 0.75, 0.95) };
    }
    case 'lick': {
      // the tongue sweeps out over the lips twice
      const sweep = Math.max(0, Math.sin(k * Math.PI * 2));
      return { open: 0.14 * hold(k, 0, 0.1, 0.9, 1), wide: 0.2, tongue: sweep, head: 0, squint: 0 };
    }
    case 'blep': {
      // the tip of the tongue left out, forgotten
      const e = hold(k, 0, 0.15, 0.85, 1);
      return { open: 0.05 * e, wide: 0, tongue: 0.45 * e, head: 0, squint: 0 };
    }
  }
}

/** The slow blink, `t` seconds in: lids down slowly, a moment shut, slowly up (0..1 shut). */
export const SLOW_BLINK = 1.5;
export function slowBlinkAt(t: number): number {
  return hold(clamp01(t / SLOW_BLINK), 0, 0.36, 0.52, 1);
}

/** The curious tilt of the head, `t` seconds in: how far over it is (0..1). */
export const TILT_LENGTH = 1.9;
export function tiltAt(t: number): number {
  return hold(clamp01(t / TILT_LENGTH), 0, 0.14, 0.75, 1);
}

/** How the ears sit (turns of the left ear about x and z; the right one mirrors z). */
export type Ears = 'neutral' | 'alert' | 'relaxed' | 'airplane' | 'droop';
export const EARS: Record<Ears, [number, number]> = {
  neutral: [0, 0],
  alert: [-0.22, -0.06],     // pricked forward: interest
  relaxed: [0.08, 0.2],      // a little apart: content, purring
  airplane: [0.14, 0.62],    // out to the sides: put out, irritated
  droop: [0.18, 0.32],       // sinking apart: sleepy
};
