// The cat's legs on the real floor: footholds from gait.ts, legs bent to them with ik.ts, paws
// kept flat. Runs after the clips have posed the skeleton, and blends over them by a weight
// (1 while it stands or walks, 0 when it sits or lies), so poses that fold the legs keep theirs.

import * as THREE from 'three';
import { freshFeet, stepFeet, type Foot, type Pt2 } from './gait';
import { aim, kneeFor } from './ik';

interface Leg { upper: THREE.Bone; lower: THREE.Bone; paw: THREE.Bone; l1: number; l2: number; front: boolean; offset: THREE.Vector3; ankleY: number }

const v = new THREE.Vector3(), w = new THREE.Vector3(), knee = new THREE.Vector3(), goal = new THREE.Vector3();
const gq = new THREE.Quaternion(), pq = new THREE.Quaternion();

export function createLegs(group: THREE.Object3D, bones: Record<string, THREE.Bone>, rest: Record<string, THREE.Vector3>) {
  const legs: Leg[] = (['fl', 'fr', 'hl', 'hr'] as const).map((id) => {
    const U = rest[id + 'U'], L = rest[id + 'L'], P = rest[id + 'P'];
    return {
      upper: bones[id + 'U'], lower: bones[id + 'L'], paw: bones[id + 'P'],
      l1: U.distanceTo(L), l2: L.distanceTo(P), front: id[0] === 'f',
      offset: new THREE.Vector3(P.x - U.x, 0, P.z - U.z),           // where the paw stands from its shoulder or hip (cat space)
      ankleY: P.y,
    };
  });
  let feet: Foot[] | null = null;
  const last = new THREE.Vector3(), vel = { x: 0, z: 0 };
  let hasLast = false;
  const saved = legs.map(() => [new THREE.Quaternion(), new THREE.Quaternion(), new THREE.Quaternion()]);

  /** Where each paw would stand under the body as it is posed now (world floor). */
  function homes(): Pt2[] {
    group.getWorldQuaternion(gq);
    return legs.map((l) => {
      l.upper.getWorldPosition(v);
      w.copy(l.offset).applyQuaternion(gq);
      return { x: v.x + w.x, z: v.z + w.z };
    });
  }

  return {
    /** The feet, for tests and the debug read-out. */
    get feet() { return feet; },
    /** After the clips: step the paws and bend the legs to them, by `weight` (0..1). */
    update(dt: number, weight: number) {
      group.updateMatrixWorld(true);
      group.getWorldPosition(v);
      if (hasLast && dt > 0) {
        const k = 1 - Math.exp(-dt * 12);
        vel.x += ((v.x - last.x) / dt - vel.x) * k; vel.z += ((v.z - last.z) / dt - vel.z) * k;
      }
      last.copy(v); hasLast = true;
      const floor = v.y;
      if (weight <= 0.001) { feet = null; return; }
      const h = homes();
      feet ??= freshFeet(h);
      stepFeet(feet, h, vel, dt);

      group.getWorldQuaternion(gq);
      const forward = new THREE.Vector3(0, 0, 1).applyQuaternion(gq);
      legs.forEach((l, i) => {
        const s = saved[i];
        s[0].copy(l.upper.quaternion); s[1].copy(l.lower.quaternion); s[2].copy(l.paw.quaternion);
        const f = feet![i];
        goal.set(f.at.x, floor + l.ankleY * group.scale.y + f.lift, f.at.z);
        l.upper.getWorldPosition(v);
        // front legs bend the elbow back, hind legs the knee forward
        const pole = forward.clone().multiplyScalar(l.front ? -1 : 1);
        const k = kneeFor(v, goal, l.l1 * group.scale.y, l.l2 * group.scale.y, pole);
        aim(l.upper, l.lower, knee.set(k.x, k.y, k.z));
        aim(l.lower, l.paw, goal);
        // the paw flat on the floor, along the body
        l.paw.parent!.getWorldQuaternion(pq);
        l.paw.quaternion.copy(pq.invert().multiply(gq));
        if (weight < 1) {
          l.upper.quaternion.copy(s[0].slerp(l.upper.quaternion, weight));
          l.lower.quaternion.copy(s[1].slerp(l.lower.quaternion, weight));
          l.paw.quaternion.copy(s[2].slerp(l.paw.quaternion, weight));
        }
        l.upper.updateMatrixWorld(true);
      });
    },
  };
}

export type Legs = ReturnType<typeof createLegs>;
