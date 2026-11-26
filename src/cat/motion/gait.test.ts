import { describe, expect, it } from 'vitest';
import { freshFeet, GAIT, stepFeet, type Foot, type Pt2 } from './gait';

/** Homes of a cat standing at (x, z) facing +z: front paws ahead, hind behind, 0.46 apart. */
const homesAt = (x: number, z: number, yaw = 0): Pt2[] => {
  const pts = [[0.23, 0.39], [-0.23, 0.39], [0.23, -0.25], [-0.23, -0.25]];
  return pts.map(([px, pz]) => ({ x: x + px * Math.cos(yaw) + pz * Math.sin(yaw), z: z - px * Math.sin(yaw) + pz * Math.cos(yaw) }));
};

function walk(seconds: number, speed: number, dt = 1 / 60, turn = 0) {
  let z = 0, yaw = 0;
  const feet = freshFeet(homesAt(0, 0));
  const log: Array<{ feet: Foot[]; homes: Pt2[] }> = [];
  for (let t = 0; t < seconds; t += dt) {
    z += speed * dt; yaw += turn * dt;
    const homes = homesAt(0, z, yaw);
    stepFeet(feet, homes, { x: 0, z: speed }, dt);
    log.push({ feet: feet.map((f) => ({ ...f, at: { ...f.at } })), homes });
  }
  return { feet, log };
}

describe('gait', () => {
  it('a planted paw does not move at all while the body walks on', () => {
    const { log } = walk(3, 2);
    for (let k = 1; k < log.length; k++) {
      for (let i = 0; i < 4; i++) {
        const a = log[k - 1].feet[i], b = log[k].feet[i];
        if (a.t < 0 && b.t < 0) expect(Math.hypot(a.at.x - b.at.x, a.at.z - b.at.z)).toBeLessThan(1e-9);
      }
    }
  });

  it('the paws keep up with the body: none falls behind more than a stride', () => {
    const { log } = walk(4, 2);
    for (const { feet, homes } of log.slice(60)) {
      feet.forEach((f, i) => expect(Math.hypot(f.at.x - homes[i].x, f.at.z - homes[i].z)).toBeLessThan(0.75));
    }
  });

  it('never more than two paws in the air, never both of a pair or both on one side', () => {
    const { log } = walk(4, 2);
    for (const { feet } of log) {
      const up = feet.map((f) => f.t >= 0);
      expect(up.filter(Boolean).length).toBeLessThanOrEqual(2);
      expect(up[0] && up[1]).toBe(false); expect(up[2] && up[3]).toBe(false);
      expect(up[0] && up[2]).toBe(false); expect(up[1] && up[3]).toBe(false);
    }
  });

  it('turning on the spot, it steps round', () => {
    const { log } = walk(2, 0, 1 / 60, 1.5);
    const steps = log.filter(({ feet }, k) => k > 0 && feet.some((f, i) => f.t >= 0 && log[k - 1].feet[i].t < 0)).length;
    expect(steps).toBeGreaterThanOrEqual(4);
  });

  it('standing still, it does not fidget', () => {
    const { log } = walk(2, 0);
    expect(log.every(({ feet }) => feet.every((f) => f.t < 0))).toBe(true);
  });

  it('a paw far from home (the cat was placed elsewhere) is put down there at once', () => {
    const feet = freshFeet(homesAt(0, 0));
    stepFeet(feet, homesAt(3, 0), { x: 0, z: 0 }, 1 / 60);
    expect(feet[0].at.x).toBeCloseTo(3.23);
    expect(GAIT.snap).toBeLessThan(3);
  });
});
