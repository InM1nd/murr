// When the cat changes pose, its parts do not move together: the body and hind legs lead, the
// chest and front legs follow, then the neck, the head, and last the ears and the tip of the
// tail (overlapping action). For each bone: how late it starts, as a share of the blend.

const DELAY: Record<string, number> = {
  root: 0, hips: 0, loin: 0.03, hlU: 0.04, hlL: 0.06, hlP: 0.08, hrU: 0.04, hrL: 0.06, hrP: 0.08,
  ribs: 0.08, chest: 0.12, flU: 0.18, flL: 0.2, flP: 0.22, frU: 0.18, frL: 0.2, frP: 0.22,
  neck: 0.24, head: 0.32, earL: 0.38, earR: 0.38,
};

/** How late a bone starts moving into a new pose (0 = with the body … 0.42 = the tail tip). */
export function delayFor(bone: string): number {
  if (bone in DELAY) return DELAY[bone];
  const t = /^tail(\d+)$/.exec(bone);
  if (t) return Math.min(0.42, 0.1 + Number(t[1]) * 0.04);
  return 0.1;
}
