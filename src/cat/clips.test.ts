import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { createClipPlayer } from './clips';

const turn = (deg: number) => new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), (deg * Math.PI) / 180);
const angle = (q: THREE.Quaternion) => (2 * Math.acos(Math.min(1, Math.abs(q.w))) * 180) / Math.PI;

function setup() {
  const root = new THREE.Bone(); root.name = 'root'; root.position.set(0, 1, 0);
  const neck = new THREE.Bone(); neck.name = 'neck'; neck.position.set(0, 0.5, 0.2);
  root.add(neck);
  const still = (name: string, deg: number, y: number) => new THREE.AnimationClip(name, 0, [
    new THREE.QuaternionKeyframeTrack('neck.quaternion', [0], turn(deg).toArray()),
    new THREE.VectorKeyframeTrack('root.position', [0], [0, y, 0]),
  ]);
  const nod = new THREE.AnimationClip('nod', 1, [new THREE.QuaternionKeyframeTrack('neck.quaternion', [0, 0.5, 1], [...turn(0).toArray(), ...turn(40).toArray(), ...turn(0).toArray()])]);
  const player = createClipPlayer([still('up', 0, 1), still('down', 60, 0.6), nod], [root, neck]);
  return { root, neck, player };
}

describe('clip player', () => {
  it('a clip at full weight poses the bones', () => {
    const { root, neck, player } = setup();
    player.apply({ down: 1 }, 0.016);
    expect(angle(neck.quaternion)).toBeCloseTo(60, 3);
    expect(root.position.y).toBeCloseTo(0.6, 6);
  });

  it('two clips blend by their weights', () => {
    const { root, neck, player } = setup();
    player.apply({ up: 0.5, down: 0.5 }, 0.016);
    expect(angle(neck.quaternion)).toBeCloseTo(30, 3);
    expect(root.position.y).toBeCloseTo(0.8, 6);
  });

  it('what the weights leave over is the rest pose', () => {
    const { root, neck, player } = setup();
    player.apply({ down: 0.5 }, 0.016);
    expect(angle(neck.quaternion)).toBeCloseTo(30, 3);
    expect(root.position.y).toBeCloseTo(0.8, 6);       // half of 0.6, half of the rest height 1
    player.apply({}, 0.016);
    expect(angle(neck.quaternion)).toBeCloseTo(0, 3);
    expect(neck.position.toArray()).toEqual([0, 0.5, 0.2]);
  });

  it('turns added after it do not pile up from frame to frame', () => {
    const { neck, player } = setup();
    for (let i = 0; i < 5; i++) {
      player.apply({ down: 1 }, 0.016);
      neck.quaternion.multiply(turn(10));
    }
    expect(angle(neck.quaternion)).toBeCloseTo(70, 3);
  });

  it('blending in with a lead: a late bone is still mostly in the old pose when an early one has arrived', () => {
    const { root, neck, player } = setup();
    // half way through blending "down" in: root (no delay) is well on its way, neck (late) has barely started
    player.apply({ up: 0.5, down: 0.5 }, 0.016, { clip: 'down', delay: (b) => (b === 'neck' ? 0.4 : 0) });
    expect(angle(neck.quaternion)).toBeLessThan(15);
    expect(root.position.y).toBeCloseTo(0.8, 6);     // root: no delay, an even blend of 1 and 0.6
    player.apply({ up: 0, down: 1 }, 0.016, { clip: 'down', delay: () => 0.4 });
    expect(angle(neck.quaternion)).toBeCloseTo(60, 3); // fully blended in, everything has arrived
  });

  it('a restarted clip begins again from its start', () => {
    const { neck, player } = setup();
    player.apply({ nod: 1 }, 0.5);
    player.restart('nod');
    player.apply({ nod: 1 }, 0.25);
    expect(angle(neck.quaternion)).toBeCloseTo(20, 1);
  });

  it('running clips move on with time; a held one stays where it was put', () => {
    const { neck, player } = setup();
    player.apply({ nod: 1 }, 0.5);
    expect(angle(neck.quaternion)).toBeCloseTo(40, 3);
    player.seek('nod', 0.25);
    player.apply({ nod: 1 }, 0.5);
    expect(angle(neck.quaternion)).toBeCloseTo(20, 1);
  });
});
