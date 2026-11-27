// The poses the cat can hold, by name. The cat built in Blender brings each as a clip in
// cat.glb (models/cat/clips.py). The tables below are the fallback skeleton's poses
// (src/cat/rig-fallback.ts): plain bone rotations that Cat3D blends between, with procedural
// layers (breathing, walk, tail wave, look-at) added on top. The newer poses have no table;
// on the fallback skeleton they show as the nearest older one (FALLBACK).

import * as THREE from 'three';

export type PoseName = 'stand' | 'sit' | 'lie' | 'eat' | 'bow' | 'angry' | 'sleep' | 'stretch' | 'groom' | 'beg' | 'scratch' | 'watch'
  | 'loaf' | 'side' | 'belly' | 'squat';
type TablePose = 'stand' | 'sit' | 'lie' | 'eat' | 'bow' | 'angry';
export const FALLBACK: Record<PoseName, TablePose> = {
  stand: 'stand', sit: 'sit', lie: 'lie', eat: 'eat', bow: 'bow', angry: 'angry',
  sleep: 'lie', stretch: 'bow', groom: 'sit', beg: 'sit', scratch: 'stand', watch: 'sit',
  loaf: 'lie', side: 'lie', belly: 'lie', squat: 'sit',
};
export type BoneName =
  | 'root' | 'hips' | 'chest' | 'head' | 'earL' | 'earR'
  | 'flU' | 'flL' | 'frU' | 'frL' | 'hlU' | 'hlL' | 'hrU' | 'hrL' | 'tail1' | 'tail2' | 'tail3' | 'tail4' | 'tail5';
export type Rot = [number, number, number];
export type Pose = Partial<Record<BoneName, Rot>> & { y?: number; z?: number };

export const BONES: BoneName[] = ['root', 'hips', 'chest', 'head', 'earL', 'earR', 'flU', 'flL', 'frU', 'frL', 'hlU', 'hlL', 'hrU', 'hrL', 'tail1', 'tail2', 'tail3', 'tail4', 'tail5'];

// Rotation conventions (radians): x+ = nose/foot-back down, y+ = turn towards the cat's left, z+ = lean to its right.
export const TAIL_REST = 0.6;   // the tail is modelled pointing back and this far (radians) above level (models/cat/repair.py)

/** The tail in a pose, root to tip: for each of its five segments, how many degrees above level
 *  it points and how far it has swung round from straight back towards the cat's left.
 *  bodyPitch is how the pose tips the hips (as in root/hips x), so "level" means level with the floor. */
function tailShape(bodyPitch: number, segs: Array<[number, number]>): Partial<Record<BoneName, Rot>> {
  const rest = new THREE.Vector3(0, Math.sin(TAIL_REST), -Math.cos(TAIL_REST));
  const toBody = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -bodyPitch);
  const out: Partial<Record<BoneName, Rot>> = {};
  let prev = new THREE.Quaternion();
  segs.forEach(([up, round], k) => {
    const e = (up * Math.PI) / 180, a = (round * Math.PI) / 180;
    const dir = new THREE.Vector3(Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e)).applyQuaternion(toBody);
    const q = new THREE.Quaternion().setFromUnitVectors(rest, dir);
    const eu = new THREE.Euler().setFromQuaternion(prev.clone().invert().multiply(q), 'XYZ');
    out[`tail${k + 1}` as BoneName] = [eu.x, eu.y, eu.z];
    prev = q;
  });
  return out;
}

export const POSES: Record<TablePose, Pose> = {
  // up like a question mark: a content cat
  stand: { ...tailShape(0, [[50, 0], [63, 0], [68, 0], [52, 0], [28, 0]]) },
  sit: {
    y: -0.25, z: -0.05,
    root: [-0.62, 0, 0], chest: [-0.06, 0, 0], head: [0.6, 0, 0],
    flU: [0.72, 0, 0], frU: [0.72, 0, 0], flL: [-0.06, 0, 0], frL: [-0.06, 0, 0],
    hlU: [-0.95, 0, -0.14], hrU: [-0.95, 0, 0.14], hlL: [1.5, 0, 0], hrL: [1.5, 0, 0],
    // on the floor, curled round the left haunch
    ...tailShape(-0.62, [[-4, 25], [-2, 60], [0, 92], [0, 118], [2, 138]]),
  },
  lie: {
    y: -0.43,
    root: [0.02, 0, 0], hips: [0, -0.22, 0], chest: [0.04, 0.2, 0], head: [0.42, 0.35, 0.16],
    flU: [-1.42, 0, 0.1], frU: [-1.42, 0, -0.1], flL: [0.12, 0, 0], frL: [0.12, 0, 0],
    hlU: [-1.45, 0, -0.2], hrU: [-1.45, 0, 0.2], hlL: [0.25, 0, 0], hrL: [0.25, 0, 0],
    earL: [0, 0, 0.12], earR: [0, 0, -0.12],
    ...tailShape(0.02, [[-26, 18], [-12, 44], [-2, 72], [0, 98], [0, 120]]),
  },
  // crouched over a bowl that stands on the floor: front legs folded forward, chest low, nose down
  eat: {
    y: -0.22,
    root: [0.3, 0, 0], chest: [0.3, 0, 0], head: [0.6, 0, 0],
    flU: [-1.1, 0, 0.18], frU: [-1.1, 0, -0.18], flL: [0.35, 0, 0], frL: [0.35, 0, 0],
    hlU: [-0.3, 0, 0], hrU: [-0.3, 0, 0],
    ...tailShape(0.3, [[34, 0], [42, 0], [45, 0], [38, 0], [24, 0]]),
  },
  bow: {
    y: -0.16,
    root: [0.36, 0, 0], chest: [0.3, 0, 0], head: [-0.78, 0, 0],
    flU: [-1.25, 0, 0.12], frU: [-1.25, 0, -0.12], flL: [0.3, 0, 0], frL: [0.3, 0, 0],
    hlU: [-0.36, 0, 0], hrU: [-0.36, 0, 0],
    ...tailShape(0.36, [[62, 0], [76, 0], [84, 0], [74, 0], [54, 0]]),
  },
  angry: {
    y: 0.04,
    hips: [-0.24, 0, 0], chest: [0.26, 0, 0], head: [0.1, 0, 0],
    earL: [0.5, 0, 0.75], earR: [0.5, 0, -0.75],
    flU: [-0.2, 0, 0.08], frU: [-0.2, 0, -0.08], hlU: [0.22, 0, -0.08], hrU: [0.22, 0, 0.08],
    // held low and stiff
    ...tailShape(-0.24, [[-8, 0], [-16, 0], [-22, 0], [-20, 0], [-14, 0]]),
  },
};
