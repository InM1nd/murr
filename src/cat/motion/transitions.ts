// Which clip carries the cat from one pose to another (made in models/cat/moves.py): sitting
// down, getting up, lying down, curling up and back. Poses come in families — watching the
// window, begging and grooming are all sitting — so a transition is chosen by the families,
// and lands on the family's pose, from which an ordinary short blend reaches the exact one.
// Pairs with no clip simply blend (part by part, overlap.ts).

import type { PoseName } from '../poses';

type Family = 'stand' | 'sit' | 'lie' | 'sleep';

const FAMILY: Record<PoseName, Family | null> = {
  stand: 'stand', sit: 'sit', watch: 'sit', beg: 'sit', groom: 'sit', lie: 'lie', sleep: 'sleep',
  eat: null, bow: null, angry: null, stretch: null, scratch: null,
};

/** clip name, and the pose it ends in */
const CLIPS: Record<string, [string, PoseName]> = {
  'stand>sit': ['sitdown', 'sit'], 'sit>stand': ['standup', 'stand'],
  'stand>lie': ['liedown', 'lie'], 'lie>stand': ['getup', 'stand'],
  'sit>lie': ['sit2lie', 'lie'], 'lie>sit': ['lie2sit', 'sit'],
  'stand>sleep': ['curlup', 'sleep'], 'sleep>stand': ['uncurl', 'stand'],
};

/**
 * The transition clip from pose `from` to pose `to`, and the pose it ends in; null if the two
 * should just blend. `has` says which clips the cat actually has.
 */
export function transitionFor(from: PoseName, to: PoseName, has: (clip: string) => boolean): { clip: string; lands: PoseName } | null {
  const a = FAMILY[from], b = FAMILY[to];
  if (!a || !b || a === b) return null;
  const t = CLIPS[`${a}>${b}`];
  return t && has(t[0]) ? { clip: t[0], lands: t[1] } : null;
}
