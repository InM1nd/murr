// Where the cat's paws stand, step by step: each paw keeps its foothold on the floor until the
// body has moved (or turned) too far from it, then steps to a new one a little ahead of where
// its "home" (under its shoulder or hip) is heading. So the paws never slide, the cat steps
// round when it turns on the spot, and squares its feet up when it stops. Plain numbers in
// and out; Cat3D bends the legs to these points (ik.ts). Floor coordinates: x, z.
//
// Legs: 0 front left, 1 front right, 2 hind left, 3 hind right. A paw may lift only while the
// other paw of its pair (front or hind) and the other paw on its side are both down, and never
// more than two at once — which gives the walking order of a cat.

export interface Pt2 { x: number; z: number }

export interface Foot {
  /** Where the paw is now (on the floor, or in the air on its way). */
  at: Pt2;
  /** How high it is lifted. */
  lift: number;
  /** Mid-step: where it left from, 0..1 of the way. -1: planted. */
  from: Pt2;
  t: number;
}

export const GAIT = {
  /** A planted paw steps when its home has moved this far away: little when standing, more at speed. */
  reachStill: 0.1, reachPerSpeed: 0.11, reachMax: 0.3,
  /** How long a step takes (s), shorter at speed. */
  stepTime: 0.3, stepTimeMin: 0.2,
  /** How high a paw lifts. */
  lift: 0.11, liftStill: 0.05,
  /** A paw this far from home (a jump, being placed) is put down there at once. */
  snap: 1.2,
};

const PAIR = [1, 0, 3, 2], SIDE = [2, 3, 0, 1];
const dist = (a: Pt2, b: Pt2) => Math.hypot(a.x - b.x, a.z - b.z);

export function freshFeet(homes: Pt2[]): Foot[] {
  return homes.map((h) => ({ at: { ...h }, lift: 0, from: { ...h }, t: -1 }));
}

/**
 * Move the paws on by dt seconds. homes: where each paw would stand under the body now;
 * vel: how the body moves over the floor (units / s). Returns the feet (changed in place).
 */
export function stepFeet(feet: Foot[], homes: Pt2[], vel: Pt2, dt: number): Foot[] {
  const speed = Math.hypot(vel.x, vel.z);
  const reach = Math.min(GAIT.reachMax, GAIT.reachStill + speed * GAIT.reachPerSpeed);
  const stepTime = Math.max(GAIT.stepTimeMin, GAIT.stepTime - speed * 0.03);
  const lift = Math.min(GAIT.lift, GAIT.liftStill + speed * 0.04);
  // where a paw should land: where its home will be when it lands, plus a little ahead in the
  // direction of travel, so its time on the floor passes through home
  const target = (i: number): Pt2 => {
    const lead = speed > 1e-3 ? Math.min(reach * 0.7, speed * stepTime) / speed : 0;
    return { x: homes[i].x + vel.x * (stepTime * 0.5 + lead), z: homes[i].z + vel.z * (stepTime * 0.5 + lead) };
  };

  for (let i = 0; i < 4; i++) {
    const f = feet[i];
    if (dist(f.at, homes[i]) > GAIT.snap) { f.at = { ...homes[i] }; f.from = { ...homes[i] }; f.t = -1; f.lift = 0; }
  }
  // paws in the air move on and come down
  for (const f of feet) {
    if (f.t < 0) continue;
    f.t = Math.min(1, f.t + dt / stepTime);
  }
  feet.forEach((f, i) => {
    if (f.t < 0) return;
    const to = target(i), k = f.t * f.t * (3 - 2 * f.t);
    f.at = { x: f.from.x + (to.x - f.from.x) * k, z: f.from.z + (to.z - f.from.z) * k };
    f.lift = Math.sin(Math.PI * f.t) * lift;
    if (f.t >= 1) { f.t = -1; f.lift = 0; }
  });
  // planted paws that have fallen too far behind their home take a step, the farthest first
  const lifted = () => feet.filter((f) => f.t >= 0).length;
  const order = [0, 1, 2, 3].sort((a, b) => dist(feet[b].at, homes[b]) - dist(feet[a].at, homes[a]));
  for (const i of order) {
    const f = feet[i];
    if (f.t >= 0 || dist(f.at, homes[i]) <= reach || lifted() >= 2) continue;
    if (feet[PAIR[i]].t >= 0 || feet[SIDE[i]].t >= 0) continue;
    f.from = { ...f.at };
    f.t = 0;
  }
  return feet;
}

/** Any paw in the air? */
export const stepping = (feet: Foot[]) => feet.some((f) => f.t >= 0);
