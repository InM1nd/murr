// The automatic choice of graphics quality: it must react to a slow device, climb back
// carefully, and never fight the player's own choice.

import { describe, expect, it } from 'vitest';
import { QualityGovernor, type Tier } from './quality';

/** Run the governor at a steady frame rate for a while; returns every tier it moved to. */
function run(g: QualityGovernor, fps: number, seconds: number): Tier[] {
  const dt = 1000 / fps, moves: Tier[] = [];
  for (let t = 0; t < seconds * 1000; t += dt) { const m = g.frame(dt); if (m) moves.push(m); }
  return moves;
}

describe('quality governor', () => {
  it('stays put while the frame rate is fine but not excellent', () => {
    const g = new QualityGovernor('mid');
    expect(run(g, 40, 60)).toEqual([]);
    expect(g.tier).toBe('mid');
  });

  it('steps down after about three slow seconds, and again if still slow', () => {
    const g = new QualityGovernor('high');
    expect(run(g, 20, 2)).toEqual([]);              // still settling after start
    expect(run(g, 20, 5)).toEqual(['mid']);
    expect(run(g, 20, 8)).toEqual(['low']);
    expect(run(g, 20, 30)).toEqual([]);             // nowhere lower to go
  });

  it('a short stutter does not cost a tier', () => {
    const g = new QualityGovernor('mid');
    run(g, 60, 5);
    expect(run(g, 15, 1)).toEqual([]);
    expect(run(g, 60, 5)).toEqual([]);
    expect(g.tier).toBe('mid');
  });

  it('steps up only after ten fast seconds', () => {
    const g = new QualityGovernor('low');
    expect(run(g, 60, 8)).toEqual([]);
    expect(run(g, 60, 6)).toEqual(['mid']);
    expect(run(g, 60, 20)).toEqual(['high']);
  });

  it('gives up on a tier it could not hold', () => {
    const g = new QualityGovernor('mid');
    expect(run(g, 60, 14)).toEqual(['high']);
    expect(run(g, 20, 8)).toEqual(['mid']);         // too heavy: back down soon after going up
    expect(run(g, 60, 120)).toEqual([]);            // …and it does not try again
    expect(g.tier).toBe('mid');
  });

  it('ignores frames that are not measurements', () => {
    const g = new QualityGovernor('mid');
    run(g, 60, 5);
    for (let i = 0; i < 50; i++) expect(g.frame(4000)).toBeNull();   // the tab was in the background
    expect(g.frame(0)).toBeNull();
    expect(g.frame(Number.NaN)).toBeNull();
    expect(g.tier).toBe('mid');
  });

  it('obeys the player and stops deciding by itself', () => {
    const g = new QualityGovernor('mid');
    expect(g.set('high')).toBe(true);
    expect(g.tier).toBe('high');
    expect(run(g, 10, 30)).toEqual([]);             // slow, but it is the player's choice
    expect(g.set('high')).toBe(false);
    expect(g.set('auto')).toBe(false);              // back to automatic: keeps the tier, starts watching
    expect(run(g, 10, 8)).toEqual(['mid']);
  });
});
