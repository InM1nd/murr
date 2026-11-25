// The cat must be able to get anywhere it is sent without walking through the furniture.

import { describe, expect, it } from 'vitest';
import { CLEARANCE, findPath, pathLength, type Obstacle, type Pt } from './nav';
import { obstaclesOf, SLOTS, spotAt, WALKABLE, type SlotId, type Spot } from './slots';

/** The smallest gap between a walked path and the edge of a footprint (negative = walked through it). */
function closest(from: Pt, path: Pt[], o: Obstacle): number {
  let min = Infinity, at = from;
  for (const p of path) {
    for (let i = 0; i <= 40; i++) {
      const t = i / 40;
      min = Math.min(min, Math.hypot(at.x + (p.x - at.x) * t - o.x, at.z + (p.z - at.z) * t - o.z) - o.r);
    }
    at = p;
  }
  return min;
}
const inside = (p: Pt, o: Obstacle) => Math.hypot(p.x - o.x, p.z - o.z) < o.r + CLEARANCE;
const everything = Object.fromEntries(Object.keys(SLOTS).map((id) => [id, 'something']));

describe('paths', () => {
  it('go straight when nothing is in the way', () => {
    expect(findPath({ x: 0, z: 0 }, { x: 1, z: -1 }, [], WALKABLE)).toEqual([{ x: 1, z: -1 }]);
    const far: Obstacle = { x: 2, z: -3, r: 0.5 };
    expect(findPath({ x: -2, z: 0 }, { x: -1, z: -1 }, [far], WALKABLE)).toHaveLength(1);
  });

  it('go round a thing in the way, and not much further than they must', () => {
    const o: Obstacle = { x: 0, z: -2, r: 0.8 };
    const from = { x: 0, z: 0 }, to = { x: 0, z: -4 };
    const path = findPath(from, to, [o], WALKABLE);
    expect(path.length).toBeGreaterThan(1);
    expect(path[path.length - 1]).toEqual(to);
    expect(closest(from, path, o)).toBeGreaterThan(CLEARANCE - 0.02);
    expect(pathLength(from, path)).toBeLessThan(4 * 1.35);
  });

  it('let the cat in and out of a thing it is using', () => {
    const bed: Obstacle = { x: 1, z: -2, r: 0.85 };
    expect(findPath({ x: 0, z: 0 }, bed, [bed], WALKABLE)).toEqual([bed]);
    expect(findPath(bed, { x: 0, z: 0 }, [bed], WALKABLE)).toEqual([{ x: 0, z: 0 }]);
  });

  it('still answer when there is no way round', () => {
    const wall: Obstacle[] = [-2, -1, 0, 1, 2].map((x) => ({ x, z: -2, r: 0.7 }));
    expect(findPath({ x: 0, z: 0 }, { x: 0, z: -4 }, wall, WALKABLE)).toEqual([{ x: 0, z: -4 }]);
  });
});

describe('the room as furnished', () => {
  const obstacles = obstaclesOf(everything);
  const spots = (['home', 'bowl', 'bed', 'play'] as Spot[]).map(spotAt);
  const places: Pt[] = [...spots, { x: -2.3, z: 0.7 }, { x: 2.3, z: 0.7 }, { x: 0, z: -4.5 }, { x: -0.6, z: -2.4 }, { x: 0.4, z: -4.6 }];

  it('has every floor slot on the floor, and no two overlapping', () => {
    const floor = (Object.keys(SLOTS) as SlotId[]).filter((id) => SLOTS[id].on === 'floor' && SLOTS[id].r > 0);
    for (const id of floor) {
      const s = SLOTS[id];
      expect(Math.abs(s.x) + s.r, id).toBeLessThanOrEqual(3);
      for (const other of floor) if (other !== id) expect(Math.hypot(s.x - SLOTS[other].x, s.z - SLOTS[other].z), `${id}/${other}`).toBeGreaterThan(s.r + SLOTS[other].r);
    }
  });

  it('every place the cat is sent to is reachable without crossing any furniture', () => {
    for (const from of places) for (const to of places) {
      if (from === to) continue;
      const path = findPath(from, to, obstacles, WALKABLE);
      for (const o of obstacles) {
        if (inside(from, o) || inside(to, o)) continue;       // it is allowed to step out of / into what it uses
        expect(closest(from, path, o), `${JSON.stringify(from)} → ${JSON.stringify(to)}`).toBeGreaterThan(0.2);
      }
      expect(pathLength(from, path)).toBeLessThan(Math.hypot(to.x - from.x, to.z - from.z) * 1.6 + 1.5);
    }
  });
});
