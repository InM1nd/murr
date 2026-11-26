import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { aim, kneeFor } from './ik';
import { follow, spring } from './spring';

const len = (a: { x: number; y: number; z: number }, b: { x: number; y: number; z: number }) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

describe('two-bone IK', () => {
  it('the knee keeps both bone lengths and the ankle reaches the target', () => {
    const hip = { x: 0, y: 0.6, z: 0 }, target = { x: 0, y: 0.05, z: 0.2 };
    const knee = kneeFor(hip, target, 0.3, 0.3, { x: 0, y: 0, z: -1 });
    expect(len(hip, knee)).toBeCloseTo(0.3, 6);
    expect(len(knee, target)).toBeCloseTo(0.3, 6);
  });

  it('it bends towards the pole: back for a front leg, forward for a hind leg', () => {
    const hip = { x: 0, y: 0.6, z: 0 }, target = { x: 0, y: 0.1, z: 0 };
    expect(kneeFor(hip, target, 0.3, 0.3, { x: 0, y: 0, z: -1 }).z).toBeLessThan(0);
    expect(kneeFor(hip, target, 0.3, 0.3, { x: 0, y: 0, z: 1 }).z).toBeGreaterThan(0);
  });

  it('out of reach, the leg straightens towards the target', () => {
    const hip = { x: 0, y: 1, z: 0 }, knee = kneeFor(hip, { x: 0, y: -1, z: 0 }, 0.3, 0.3, { x: 0, y: 0, z: 1 });
    expect(knee.y).toBeCloseTo(0.7, 3);
  });

  it('aim turns a bone so that its child joint points at the goal', () => {
    const root = new THREE.Object3D(); root.rotation.y = 0.7;
    const bone = new THREE.Bone(); bone.position.set(0, 1, 0); root.add(bone);
    const child = new THREE.Bone(); child.position.set(0, -0.5, 0); bone.add(child);
    root.updateMatrixWorld(true);
    const goal = new THREE.Vector3(0.4, 0.8, 0.3);
    aim(bone, child, goal);
    const j = bone.getWorldPosition(new THREE.Vector3()), c = child.getWorldPosition(new THREE.Vector3());
    const want = goal.clone().sub(j).normalize(), got = c.sub(j).normalize();
    expect(got.distanceTo(want)).toBeLessThan(1e-6);
  });
});

describe('spring', () => {
  it('follows its target, overshoots a little when lightly damped, and settles', () => {
    const s = spring(0);
    let peak = 0;
    for (let i = 0; i < 240; i++) peak = Math.max(peak, follow(s, 1, 1 / 60, 2, 0.4));
    expect(peak).toBeGreaterThan(1.05);
    expect(s.x).toBeCloseTo(1, 2);
  });

  it('critically damped, it does not overshoot', () => {
    const s = spring(0);
    let peak = 0;
    for (let i = 0; i < 240; i++) peak = Math.max(peak, follow(s, 1, 1 / 60, 2, 1));
    expect(peak).toBeLessThanOrEqual(1.0001);
  });
});
