// Bending a leg to reach a point: the knee of a two-bone chain (hip → knee → ankle) found with
// the law of cosines, bent towards a pole (front legs bend their elbow back, hind legs their knee
// forward). The maths is plain vectors and tested on its own; aim() turns a bone so that its
// child joint points where the solution says.

import * as THREE from 'three';

export interface V3 { x: number; y: number; z: number }

/**
 * Where the knee goes so that the chain hip –l1– knee –l2– ankle reaches `target`, bending
 * towards `pole` (a direction). An out-of-reach target is reached as far as the chain allows.
 */
export function kneeFor(hip: V3, target: V3, l1: number, l2: number, pole: V3): V3 {
  const dx = target.x - hip.x, dy = target.y - hip.y, dz = target.z - hip.z;
  const d0 = Math.hypot(dx, dy, dz) || 1e-6;
  const d = Math.min(l1 + l2 - 1e-4, Math.max(Math.abs(l1 - l2) + 1e-4, d0));
  const ux = dx / d0, uy = dy / d0, uz = dz / d0;
  // the pole, made square to the hip–target line
  const pd = pole.x * ux + pole.y * uy + pole.z * uz;
  let px = pole.x - ux * pd, py = pole.y - uy * pd, pz = pole.z - uz * pd;
  const pl = Math.hypot(px, py, pz) || 1;
  px /= pl; py /= pl; pz /= pl;
  const cosA = (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d);
  const along = l1 * cosA, out = l1 * Math.sqrt(Math.max(0, 1 - cosA * cosA));
  return { x: hip.x + ux * along + px * out, y: hip.y + uy * along + py * out, z: hip.z + uz * along + pz * out };
}

const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
const q = new THREE.Quaternion(), pw = new THREE.Quaternion(), bw = new THREE.Quaternion();

/**
 * Turn `bone` so that its child joint `child` (a bone below it) points from the bone's joint
 * towards `goal` (world space). Matrices of the bone's subtree are brought up to date.
 */
export function aim(bone: THREE.Bone, child: THREE.Object3D, goal: THREE.Vector3) {
  bone.getWorldPosition(a);
  child.getWorldPosition(b);
  b.sub(a).normalize();
  c.copy(goal).sub(a).normalize();
  if (b.lengthSq() < 1e-8 || c.lengthSq() < 1e-8) return;
  q.setFromUnitVectors(b, c);                         // the turn needed, in world space
  bone.getWorldQuaternion(bw);
  bone.parent!.getWorldQuaternion(pw);
  bone.quaternion.copy(pw.invert().multiply(q.multiply(bw)));
  bone.updateMatrixWorld(true);
}
