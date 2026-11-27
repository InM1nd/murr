// Which clip carries the cat from one pose to another (made in models/cat/moves.py): sitting
// down, getting up, lying down, curling up and back, rolling onto its side and its back. Poses
// come in families — watching the window, begging and grooming are all sitting; the loaf is
// lying — so a transition is chosen by the families, and lands on the family's pose, from which
// an ordinary short blend reaches the exact one. Where no clip joins two families directly, the
// cat goes by way of a third (standing to belly up: it lies down, then rolls over): the first
// clip is returned, and when it lands Cat3D asks again from there.
// Pairs with no way at all simply blend (part by part, overlap.ts).

import type { PoseName } from '../poses';

type Family = 'stand' | 'sit' | 'lie' | 'sleep' | 'side' | 'belly';

const FAMILY: Record<PoseName, Family | null> = {
  stand: 'stand', sit: 'sit', watch: 'sit', beg: 'sit', groom: 'sit', lie: 'lie', loaf: 'lie', sleep: 'sleep',
  side: 'side', belly: 'belly',
  eat: null, bow: null, angry: null, stretch: null, scratch: null, squat: null,
};

/** clip name, and the pose it ends in */
const CLIPS: Record<string, [string, PoseName]> = {
  'stand>sit': ['sitdown', 'sit'], 'sit>stand': ['standup', 'stand'],
  'stand>lie': ['liedown', 'lie'], 'lie>stand': ['getup', 'stand'],
  'sit>lie': ['sit2lie', 'lie'], 'lie>sit': ['lie2sit', 'sit'],
  'stand>sleep': ['curlup', 'sleep'], 'sleep>stand': ['uncurl', 'stand'],
  'lie>side': ['flop', 'side'], 'side>lie': ['unflop', 'lie'],
  'lie>belly': ['roll', 'belly'], 'belly>lie': ['unroll', 'lie'],
};
const FAMILIES: Family[] = ['stand', 'sit', 'lie', 'sleep', 'side', 'belly'];

/**
 * The transition clip from pose `from` towards pose `to`, and the pose it ends in; null if the
 * two should just blend. `has` says which clips the cat actually has.
 */
export function transitionFor(from: PoseName, to: PoseName, has: (clip: string) => boolean): { clip: string; lands: PoseName } | null {
  const a = FAMILY[from], b = FAMILY[to];
  if (!a || !b || a === b) return null;
  const clip = (x: Family, y: Family) => { const t = CLIPS[`${x}>${y}`]; return t && has(t[0]) ? t : null; };
  const direct = clip(a, b);
  if (direct) return { clip: direct[0], lands: direct[1] };
  // by way of another family: the first leg now, the rest when it lands
  for (const m of FAMILIES) {
    const first = clip(a, m);
    if (first && clip(m, b)) return { clip: first[0], lands: first[1] };
  }
  return null;
}
