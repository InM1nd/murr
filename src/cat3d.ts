// Barsik in real 3D.
//
// The generator gave us shape only (no texture, no skeleton), so everything
// else is built here at load time:
//   1. PAINT  — the four reference renders are projected onto the mesh by a shader
//               (front / back / left / right, blended by which way a surface faces).
//               Side pictures are warped between landmarks because the mesh is
//               shorter than the drawing.
//   2. RIG    — a small skeleton is placed from the mesh's own proportions and the
//               skin weights are computed from simple volumes around each bone.
//   3. ANIMATE— poses are plain tables of bone rotations, blended smoothly, with
//               procedural layers on top (breathing, tail, ears, look-at, walk cycle).

import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

interface EyeInfo { u: number; v: number; rx: number; ry: number }
interface ViewInfo { u0: number; u1: number; v0: number; v1: number; paws: number[]; bodyL: number; bodyR: number; eyes?: EyeInfo[]; bodyEnd?: number; tail?: { u: number; half: number } }
interface ModelInfo { views: Record<'front' | 'left' | 'right' | 'back', ViewInfo> & { top?: ViewInfo } }

export type PoseName = 'stand' | 'sit' | 'lie' | 'eat' | 'bow' | 'angry';
type BoneName =
  | 'root' | 'hips' | 'chest' | 'head' | 'earL' | 'earR'
  | 'flU' | 'flL' | 'frU' | 'frL' | 'hlU' | 'hlL' | 'hrU' | 'hrL' | 'tail1' | 'tail2' | 'tail3' | 'tail4' | 'tail5';
type Rot = [number, number, number];
type Pose = Partial<Record<BoneName, Rot>> & { y?: number; z?: number };

// Rotation conventions (radians): x+ = nose/foot-back down, y+ = turn towards the cat's left, z+ = lean to its right.
const TAIL_REST = 0.6;   // the tail is modelled pointing back and this far (radians) above level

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

export const POSES: Record<PoseName, Pose> = {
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
const BONES: BoneName[] = ['root', 'hips', 'chest', 'head', 'earL', 'earR', 'flU', 'flL', 'frU', 'frL', 'hlU', 'hlL', 'hrU', 'hrL', 'tail1', 'tail2', 'tail3', 'tail4', 'tail5'];

const VERT = /* glsl */ `
#include <common>
#include <skinning_pars_vertex>
varying vec3 vRest;
varying vec3 vRestN;
varying vec3 vN;
varying vec3 vView;
varying float vAO;
varying vec2 vTail;
attribute float ao;
attribute vec2 tailUV;           // (0 on the body, 1 + distance along the tail on the tail; sideways position across it)
uniform float uShell;
void main() {
  vAO = ao;
  vTail = tailUV;
  vRest = position;
  vRestN = normal;
  #include <beginnormal_vertex>
  #include <skinbase_vertex>
  #include <skinnormal_vertex>
  #include <begin_vertex>
  #include <skinning_vertex>
  transformed += normalize(objectNormal) * uShell;
  vec4 mv = modelViewMatrix * vec4(transformed, 1.0);
  vN = normalize(normalMatrix * objectNormal);
  vView = -mv.xyz;
  gl_Position = projectionMatrix * mv;
}`;

const FRAG = /* glsl */ `
precision highp float;
varying vec3 vRest;
varying vec3 vRestN;
varying vec3 vN;
varying vec3 vView;
varying float vAO;
uniform sampler2D tFront, tBack, tLeft, tRight, tTop;
uniform vec4 uFront, uBack;      // (centreU, scale, vBottom, xCentre) — each picture has its own scale
uniform vec4 uSide;              // (vBottom, scale) of the left picture, then of the right one
uniform vec4 uTop;               // (centreU, scale, 1 if there is a top picture, model height)
uniform float uZT[3], uVT[3];    // top picture: nose / end of body / tail tip, on the model and in the picture
uniform float uZ[5];             // mesh landmarks, nose → end of the rump
uniform vec4 uTail;              // the tail's strip in the top picture: (centre u, half width, v at the root, v at the tip)
uniform vec4 uBackTail;          // the tail painted across the rump in the back picture: (centre u, half width, v top, v bottom)
varying vec2 vTail;
uniform float uUL[5], uUR[5];    // matching picture landmarks for the left / right views
uniform vec4 uFace;              // centre of the face patch (x, y, zStart)
uniform vec4 uEye[2];            // each eye in the front picture: (u, v from top, half-width, half-height)
uniform vec4 uLids;              // (upper lid 0..1, lower lid 0..1, smile 0..1, angry 0..1)
uniform vec3 uGaze;              // (look x, look y, pupil size)
uniform float uShellT;           // 0 = skin, 0..1 = fur shell layer
uniform vec3 uTint;
uniform float uDebug;

float warp(float z, float us[5]) {
  for (int i = 0; i < 4; i++) {
    if (z >= uZ[i + 1] || i == 3) {
      float t = (uZ[i] - z) / max(1e-4, uZ[i] - uZ[i + 1]);
      return mix(us[i], us[i + 1], t);
    }
  }
  return us[4];
}
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }

vec3 furAt(vec2 t) { return texture2D(tFront, vec2(t.x, 1.0 - t.y)).rgb; }

// One eye, drawn over the painted face so it stays crisp at any size and can move.
// t = position in the front picture (v from the top), side = +1 / -1 (which way the nose is).
vec3 drawEye(vec3 base, vec2 t, vec4 e, float side) {
  vec2 q = (t - e.xy) / e.w;                 // 1 = half of the eye height
  float xn = q.x / (e.z / e.w);
  float d = length(vec2(xn, q.y));           // 1 on the eye outline
  if (d > 1.1) return base;

  // ---- eyelids. Each lid starts on the eye's own outline and travels across the
  // opening, so it always follows the shape of the eye instead of sliding over it.
  float arch = sqrt(max(0.0, 1.0 - xn * xn));                             // outline height at this x
  float meet = 0.3 + mix(0.22, -0.6, uLids.z) * (1.0 - xn * xn);          // where shut lids meet
  float yU = mix(-arch - 0.08, meet, uLids.x);
  yU = mix(yU, max(yU, -0.3 + 0.5 * xn * side), uLids.w);                 // angry: slanted brow
  float yL = mix(arch + 0.08, meet, uLids.y);
  float shut = smoothstep(0.75, 1.0, min(uLids.x, uLids.y));              // lids have met
  float cover = max(1.0 - smoothstep(yU - 0.035, yU + 0.035, q.y), smoothstep(yL - 0.035, yL + 0.035, q.y));

  // ---- the eyeball
  vec3 sclera = vec3(0.98, 0.97, 0.94) * (1.0 - 0.2 * smoothstep(0.35, 1.0, d));
  vec2 ic = vec2(side * 0.28 + uGaze.x * 0.3, 0.05 + uGaze.y * 0.24);
  float R = 0.8;
  float r = length(q - ic) / R;              // 1 on the iris edge
  float ang = atan(q.y - ic.y, q.x - ic.x);
  vec3 iris = mix(vec3(0.86, 0.8, 0.3), vec3(0.5, 0.56, 0.15), smoothstep(0.3, 0.9, r));
  iris *= 0.92 + 0.1 * sin(ang * 26.0) * smoothstep(0.4, 0.85, r) + 0.07 * hash(vec2(floor(ang * 36.0), 3.0));
  iris *= 1.0 + 0.3 * smoothstep(-0.3, 0.9, (q.y - ic.y) / R);          // light pools in the lower half
  iris = mix(iris, vec3(0.2, 0.22, 0.06), smoothstep(0.82, 1.0, r));    // dark outer ring
  vec3 eye = mix(iris, sclera, smoothstep(0.97, 1.03, r));
  float pr = 0.53 * uGaze.z;
  eye = mix(vec3(0.03, 0.02, 0.02), eye, smoothstep(pr - 0.035, pr + 0.035, r));
  // the upper lid shades the eyeball just below its edge, wherever that edge is right now
  eye *= 1.0 - 0.5 * (1.0 - smoothstep(0.0, 0.55, q.y - yU));
  // catch-lights stay put while the gaze moves: that is what makes an eye look wet and alive
  vec2 h1 = ic * 0.5 + vec2(0.2, -0.36), h2 = ic * 0.5 + vec2(-0.27, 0.3);
  eye = mix(eye, vec3(1.0), 1.0 - smoothstep(0.17, 0.215, length(q - h1)));
  eye = mix(eye, vec3(1.0), 0.75 * (1.0 - smoothstep(0.055, 0.1, length(q - h2))));

  // ---- lid skin: the coat colour read just outside the eye on four sides and blended
  // across the opening, so the lid matches the fur it grows out of on every edge
  vec2 nq = vec2(xn, q.y);
  vec3 cT = furAt(e.xy + vec2(0.0, -1.5 * e.w)), cB = furAt(e.xy + vec2(0.0, 1.5 * e.w));
  vec3 cI = furAt(e.xy + vec2(side * 1.45 * e.z, 0.15 * e.w)), cO = furAt(e.xy + vec2(-side * 1.45 * e.z, 0.0));
  float wTp = 1.0 / (0.1 + dot(nq - vec2(0.0, -1.0), nq - vec2(0.0, -1.0)));
  float wBt = 1.0 / (0.1 + dot(nq - vec2(0.0, 1.0), nq - vec2(0.0, 1.0)));
  float wIn = 1.0 / (0.1 + dot(nq - vec2(side, 0.0), nq - vec2(side, 0.0)));
  float wOu = 1.0 / (0.1 + dot(nq - vec2(-side, 0.0), nq - vec2(-side, 0.0)));
  vec3 lid = (cT * wTp + cB * wBt + cI * wIn + cO * wOu) / (wTp + wBt + wIn + wOu);
  vec2 fb = vec2(q.x * 30.0 + q.y * 5.0, q.y * 11.0);
  vec2 fi = floor(fb), ff = fract(fb); ff = ff * ff * (3.0 - 2.0 * ff);
  lid *= 0.94 + 0.1 * mix(mix(hash(fi), hash(fi + vec2(1.0, 0.0)), ff.x), mix(hash(fi + vec2(0.0, 1.0)), hash(fi + vec2(1.0, 1.0)), ff.x), ff.y);
  // the lid is a rounded thing over a ball: a little lighter in the middle, darker at its edge
  float upper = step(q.y, (yU + yL) * 0.5);
  float fromEdge = upper > 0.5 ? yU - q.y : q.y - yL;
  lid *= 0.9 + 0.12 * smoothstep(0.0, 0.5, fromEdge);
  // lash line along each lid's edge
  float lash = (1.0 - smoothstep(0.045, 0.1, abs(q.y - yU))) * smoothstep(0.02, 0.12, uLids.x + uLids.w);
  lash = max(lash, (1.0 - smoothstep(0.035, 0.08, abs(q.y - yL))) * smoothstep(0.5, 0.8, uLids.y));
  lid = mix(lid, vec3(0.19, 0.1, 0.06), lash * 0.95);
  eye = mix(eye, lid, cover);

  // ---- outline: the rim of the opening, heavier along the top like a lash line.
  // When the lids have met there is no opening left, so the rim fades into the fur.
  float rim = smoothstep(0.88 - 0.1 * smoothstep(0.1, -0.8, q.y), 0.97, d);
  eye = mix(eye, mix(vec3(0.15, 0.08, 0.05), lid, shut), rim * (1.0 - shut * 0.85));
  return mix(eye, base, smoothstep(0.98, 1.06, d));
}

// The back picture has the tail painted across the rump. The model has a real tail, so
// fold that strip away and show the plain fur beside it instead (mirrored about its edge).
vec2 untail(vec2 uv) {
  float v = 1.0 - uv.y;
  float du = uv.x - uBackTail.x, a = abs(du);
  float m = (1.0 - smoothstep(uBackTail.y - 0.004, uBackTail.y + 0.012, a))
    * smoothstep(uBackTail.z, uBackTail.z + 0.05, v) * (1.0 - smoothstep(uBackTail.w, uBackTail.w + 0.03, v));
  float folded = uBackTail.y + 0.012 + (uBackTail.y - a) * 0.6;
  return vec2(uBackTail.x + (du < 0.0 ? -1.0 : 1.0) * mix(a, folded, m), uv.y);
}

void main() {
  vec3 n = normalize(vRestN);
  vec3 p = vRest;
  float wF = pow(max(n.z, 0.0), 2.5), wB = pow(max(-n.z, 0.0), 2.5);
  float wL = pow(max(n.x, 0.0), 2.5), wR = pow(max(-n.x, 0.0), 2.5);
  // surfaces that face straight up or down belong to whichever side they are on
  wL += 0.004 * step(0.0, p.x); wR += 0.004 * step(p.x, 0.0);
  // the face (eyes, nose, muzzle) is painted from the front picture only
  vec3 fq = (p - uFace.xyz) / vec3(0.46, 0.34, 1.0);
  float face = (1.0 - smoothstep(0.75, 1.0, length(fq.xy))) * smoothstep(0.0, 0.1, fq.z);
  wF = mix(wF, 1.0, face); wB *= 1.0 - face; wL *= 1.0 - face; wR *= 1.0 - face;
  // the back, the top of the head and the tail are seen best from above (not the paws:
  // from above they are hidden under the body)
  float wT = uTop.z * pow(max(n.y, 0.0), 3.0) * 1.6 * (1.0 - face) * smoothstep(uTop.w * 0.3, uTop.w * 0.42, p.y);
  // on the head only the crown and the back of it: the forehead mark belongs to the front picture
  wT *= mix(1.0, smoothstep(uFace.z - 0.12, uFace.z - 0.42, p.z), smoothstep(uTop.w * 0.5, uTop.w * 0.56, p.y));
  float sum = wF + wB + wL + wR + wT;

  // look up colour slightly inside the surface: edges of each picture are fuzzy fur tips
  vec3 s = p - n * 0.035;
  vec2 uvF = vec2(uFront.x + (s.x - uFront.w) * uFront.y, 1.0 - (uFront.z - s.y * uFront.y));
  vec2 uvB = vec2(uBack.x - (s.x - uBack.w) * uBack.y, 1.0 - (uBack.z - s.y * uBack.y));
  vec2 uvL = vec2(warp(s.z, uUL), 1.0 - (uSide.x - s.y * uSide.y));
  vec2 uvR = vec2(warp(s.z, uUR), 1.0 - (uSide.z - s.y * uSide.w));
  // from above: nose at the top of the picture, the cat's left side on the left
  float tz = s.z >= uZT[1]
    ? mix(uVT[0], uVT[1], (uZT[0] - s.z) / max(1e-4, uZT[0] - uZT[1]))
    : mix(uVT[1], uVT[2], (uZT[1] - s.z) / max(1e-4, uZT[1] - uZT[2]));
  vec2 uvT = vec2(uTop.x - (s.x - uFront.w) * uTop.y, 1.0 - tz);

  vec3 front = texture2D(tFront, uvF).rgb;
  if (face > 0.0) {
    // the eyes use the un-shifted position so they sit exactly where they are drawn
    vec2 tF = vec2(uFront.x + (p.x - uFront.w) * uFront.y, uFront.z - p.y * uFront.y);
    front = drawEye(front, tF, uEye[0], 1.0);
    front = drawEye(front, tF, uEye[1], -1.0);
  }
  vec3 col = front * wF + texture2D(tBack, untail(uvB)).rgb * wB + texture2D(tLeft, uvL).rgb * wL + texture2D(tRight, uvR).rgb * wR;
  if (wT > 0.0005) col += texture2D(tTop, uvT).rgb * wT;
  col /= sum;

  // the tail is its own thing: the strip of the top picture that shows it, wrapped around it
  if (vTail.x > 0.5) {
    float ts = vTail.x - 1.0;
    col = uTail.y > 0.0
      ? texture2D(tTop, vec2(uTail.x + uTail.y * 0.8 * vTail.y, 1.0 - mix(uTail.z, uTail.w, ts))).rgb
      : mix(vec3(0.96, 0.58, 0.15), vec3(0.97, 0.91, 0.83), smoothstep(0.8, 0.9, ts));
  }

  vec3 N = normalize(vN), V = normalize(vView);
  float rim = pow(1.0 - max(dot(N, V), 0.0), 2.6);
  // gentle key light from the window/lamp side, on top of the light baked into the pictures
  float key = dot(N, normalize(vec3(0.45, 0.55, 0.7))) * 0.5 + 0.5;
  float shade = 0.88 + 0.2 * key;
  // depth: creases (neck, between the legs) and anything facing the floor sit in shadow
  shade *= mix(1.0, vAO, 0.8) * mix(0.9, 1.0, smoothstep(-0.95, 0.1, n.y));
  // ...except the slope under the chin. It is white fur between the white muzzle and the
  // white chest; shading it separates it from both and it reads as a gap under the head.
  float chin = smoothstep(0.05, -0.35, n.y) * smoothstep(uTop.w * 0.43, uTop.w * 0.47, p.y)
    * (1.0 - smoothstep(uTop.w * 0.585, uTop.w * 0.615, p.y)) * step(uFace.z - 0.45, p.z);
  col *= mix(shade, 1.04, chin * 0.9);
  col = mix(vec3(dot(col, vec3(0.3, 0.59, 0.11))), col, 1.07);
  col += vec3(1.0, 0.85, 0.62) * rim * 0.16;          // plush sheen at grazing angles
  col *= uTint;
  if (uDebug > 0.5) col = vec3(wF, wL + wR, wB) / sum;
  if (uDebug > 1.5) col = vec3(0.82) * (0.25 + 0.75 * max(dot(N, normalize(vec3(0.3, 0.75, 0.6))), 0.0));   // clay: shape only

  float alpha = 1.0;
  if (uShellT > 0.0) {
    // Fur: fine opaque strands that only show near the outline, each thinner towards its
    // tip, so the edge of the cat is broken up like wool instead of glowing.
    float ndv = max(dot(N, V), 0.0);
    float edge = 1.0 - smoothstep(0.22, 0.58, ndv);
    vec3 an = abs(n);
    vec2 g = (an.z > an.x && an.z > an.y) ? p.xy : (an.x > an.y ? p.zy : p.xz);
    vec2 cp = g * 120.0;
    vec2 ci = floor(cp), cf = fract(cp) - 0.5;
    float h = hash(ci);
    vec2 jit = (vec2(hash(ci + 3.1), hash(ci + 7.7)) - 0.5) * 0.4;
    float rad = 0.4 * (1.0 - uShellT * 0.75) * step(0.15 + uShellT * 0.45, h);
    if (edge < 0.04 || length(cf - jit) > rad) discard;
    alpha = edge;
    col *= 0.95 + 0.1 * h;
  }
  gl_FragColor = vec4(col, alpha);
}`;

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const smooth = (a: number, b: number, v: number) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

function capsuleDist(p: THREE.Vector3, a: THREE.Vector3, b: THREE.Vector3) {
  const ab = b.clone().sub(a), ap = p.clone().sub(a);
  const t = clamp(ap.dot(ab) / Math.max(1e-6, ab.lengthSq()), 0, 1);
  return ap.sub(ab.multiplyScalar(t)).length();
}

export interface Cat3DOptions { shells?: number; debug?: boolean; file?: string; /** false = keep the sculpted whiskers (debugging) */ tidy?: boolean; /** false = leave the chin as the generator made it */ chin?: boolean; chinAmp?: number; /** false = old skinning of the jaw (debugging) */ jaw?: boolean }
export const MODEL_FILE = 'barsik-raw.glb';

export class Cat3D {
  group = new THREE.Group();
  material!: THREE.ShaderMaterial;
  bones = {} as Record<BoneName, THREE.Bone>;
  rest = {} as Record<BoneName, THREE.Vector3>;
  height = 2;
  info = { zf: 0, zh: 0, px: 0, zButt: 0, zMin: 0, zMax: 0 };
  private shells: THREE.SkinnedMesh[] = [];
  private whiskers: THREE.Group[] = [];
  private saccade: [number, number] = [0, 0];
  private saccadeAt = 1;
  private gazeX = 0; private gazeY = 0;
  private from: Pose = {};
  private to: Pose = {};
  private blend = 1;
  private blendSpeed = 3;
  private t = 0;
  private walk = 0;       // 0..1 weight of the walk cycle
  private walkTarget = 0;
  private walkPhase = 0;
  private lookX = 0; private lookY = 0; private lookTX = 0; private lookTY = 0;
  private yaw = 0; private yawTarget = 0;
  private blinkAt = 2; private blinkT = -1;
  private earAt = 3; private earT = -1; private earSide = 1;
  private jump = -1; private jumpDir = 0;
  private squash = -1;
  /** Targets, eased every frame. half = drowsy lids, pupil = 0.6 (slit) … 1.35 (wide). */
  eyes = { closed: 0, happy: 0, angry: 0, half: 0, pupil: 1 };
  private eyesNow = { closed: 0, happy: 0, angry: 0, half: 0, pupil: 1 };
  tailEnergy = 0.25;      // 0 calm sway … 1 lashing
  shiver = 0;             // purr vibration
  poseName: PoseName = 'stand';

  static async load(base = '/models/', opts: Cat3DOptions = {}): Promise<Cat3D> {
    const info = await fetch(base + 'barsik.json').then((r) => r.json() as Promise<ModelInfo>);
    const names = ['front', 'back', 'left', 'right', ...(info.views.top ? ['top'] : [])];
    const [gltf, ...tex] = await Promise.all([
      new GLTFLoader().loadAsync(base + (opts.file ?? MODEL_FILE)),
      ...names.map((n) => new THREE.TextureLoader().loadAsync(`${base}tex-${n}.webp`)),
    ]);
    for (const t of tex) { t.colorSpace = THREE.NoColorSpace; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; t.anisotropy = 4; }
    let src: THREE.Mesh | null = null;
    gltf.scene.traverse((o) => { if ((o as THREE.Mesh).isMesh && !src) src = o as THREE.Mesh; });
    if (!src) throw new Error('no mesh in model');
    const cat = new Cat3D();
    cat.build((src as THREE.Mesh).geometry.clone(), info, tex, opts);
    return cat;
  }

  // ------------------------------------------------------------------ build
  private build(geo: THREE.BufferGeometry, info: ModelInfo, tex: THREE.Texture[], opts: Cat3DOptions) {
    geo.computeBoundingBox();
    geo.translate(0, -geo.boundingBox!.min.y, 0); // paws on y = 0
    geo.computeVertexNormals();
    geo.computeBoundingBox();
    const bb = geo.boundingBox!;
    const H = (this.height = bb.max.y);
    let pos = geo.getAttribute('position') as THREE.BufferAttribute;
    let n = pos.count;
    const P = (i: number, out = new THREE.Vector3()) => out.fromBufferAttribute(pos, i);

    // ---- measure the cat: where the paws stand, where the body ends and the tail starts
    const pawZ: number[] = [];
    let px = 0, pc = 0;
    const v = new THREE.Vector3();
    for (let i = 0; i < n; i++) { P(i, v); if (v.y < H * 0.06) { pawZ.push(v.z); px += Math.abs(v.x); pc++; } }
    pawZ.sort((a, b) => a - b);
    let split = 0, gap = 0;
    for (let i = 1; i < pawZ.length; i++) if (pawZ[i] - pawZ[i - 1] > gap) { gap = pawZ[i] - pawZ[i - 1]; split = (pawZ[i] + pawZ[i - 1]) / 2; }
    const mean = (a: number[]) => a.reduce((s, x) => s + x, 0) / Math.max(1, a.length);
    const zh = mean(pawZ.filter((z) => z < split)), zf = mean(pawZ.filter((z) => z >= split));
    px /= Math.max(1, pc);
    const SL = 48, lo = new Float32Array(SL).fill(1e9), hi = new Float32Array(SL).fill(-1e9);
    for (let i = 0; i < n; i++) {
      P(i, v);
      const s = clamp(Math.floor(((v.z - bb.min.z) / (bb.max.z - bb.min.z)) * SL), 0, SL - 1);
      lo[s] = Math.min(lo[s], v.y); hi[s] = Math.max(hi[s], v.y);
    }
    let zButt = zh - 0.3;
    for (let s = 0; s < SL; s++) if ((hi[s] - lo[s]) / H > 0.42) { zButt = bb.min.z + (s / SL) * (bb.max.z - bb.min.z); break; }
    this.info = { zf, zh, px, zButt, zMin: bb.min.z, zMax: bb.max.z };

    // ---- tidy the face: the generator sculpted whiskers as thin ribbons and gave the
    // eyes rough rims. Melt both into the surface; the painted picture draws them instead.
    {
      const index = geo.getIndex()!;
      const adj: Array<Set<number>> = Array.from({ length: n }, () => new Set<number>());
      for (let f = 0; f < index.count; f += 3) {
        const a = index.getX(f), b = index.getX(f + 1), c2 = index.getX(f + 2);
        adj[a].add(b).add(c2); adj[b].add(a).add(c2); adj[c2].add(a).add(b);
      }
      const relax = (pick: (x: number, y: number, z: number) => boolean, rounds: number, k: number) => {
        const ids: number[] = [];
        for (let i = 0; i < Math.min(n, adj.length); i++) { P(i, v); if (pick(v.x, v.y, v.z)) ids.push(i); }
        const acc = new THREE.Vector3(), w = new THREE.Vector3();
        for (let r = 0; r < rounds; r++) {
          const next = ids.map((i) => {
            acc.set(0, 0, 0);
            for (const j of adj[i]) acc.add(P(j, w));
            return P(i, new THREE.Vector3()).lerp(acc.multiplyScalar(1 / adj[i].size), k);
          });
          ids.forEach((i, t) => pos.setXYZ(i, next[t].x, next[t].y, next[t].z));
        }
      };
      // Whiskers were sculpted as thin sheets standing off the cheeks. A sheet is easy to
      // recognise: right behind each of its points there is another surface facing the
      // opposite way. Cut those sheets out and patch the holes they leave.
      if (opts.tidy !== false) {
        const nrm = geo.getAttribute('normal') as THREE.BufferAttribute;
        const inZone = (i: number) => { P(i, v); return v.y > H * 0.47 && v.y < H * 0.69 && v.z > zf - 0.08; };
        const CELL = 0.045, key = (x: number, y: number, z: number) => `${Math.floor(x / CELL)},${Math.floor(y / CELL)},${Math.floor(z / CELL)}`;
        const grid = new Map<string, number[]>();
        const zone: number[] = [];
        for (let i = 0; i < n; i++) if (inZone(i)) { zone.push(i); P(i, v); const k = key(v.x, v.y, v.z); (grid.get(k) ?? grid.set(k, []).get(k)!).push(i); }
        const thin = new Uint8Array(n);
        const pi = new THREE.Vector3(), pj = new THREE.Vector3(), ni = new THREE.Vector3(), nj = new THREE.Vector3();
        for (const i of zone) {
          P(i, pi); ni.fromBufferAttribute(nrm, i);
          const cx0 = Math.floor(pi.x / CELL), cy0 = Math.floor(pi.y / CELL), cz0 = Math.floor(pi.z / CELL);
          search: for (let dx = -1; dx <= 1; dx++) for (let dy2 = -1; dy2 <= 1; dy2++) for (let dz = -1; dz <= 1; dz++) {
            for (const j of grid.get(`${cx0 + dx},${cy0 + dy2},${cz0 + dz}`) ?? []) {
              P(j, pj).sub(pi);
              if (pj.lengthSq() > CELL * CELL) continue;
              nj.fromBufferAttribute(nrm, j);
              if (ni.dot(nj) < -0.35 && pj.dot(ni) < -0.003) { thin[i] = 1; break search; }
            }
          }
        }
        // take the rim of each sheet too
        for (let ring = 0; ring < 2; ring++) {
          const grow: number[] = [];
          for (const i of zone) if (!thin[i]) for (const j of adj[i]) if (thin[j]) { grow.push(i); break; }
          for (const i of grow) thin[i] = 1;
        }
        const keep: number[] = [];
        for (let f = 0; f < index.count; f += 3) {
          const a2 = index.getX(f), b2 = index.getX(f + 1), c3 = index.getX(f + 2);
          if (!thin[a2] && !thin[b2] && !thin[c3]) keep.push(a2, b2, c3);
        }
        // patch holes: walk each open edge loop and close it with a fan
        const half = new Map<string, number>();
        for (let f = 0; f < keep.length; f += 3) for (let e = 0; e < 3; e++) half.set(`${keep[f + e]}>${keep[f + ((e + 1) % 3)]}`, 1);
        const nextOpen = new Map<number, number>();
        for (const k of half.keys()) { const [s, t] = k.split('>').map(Number); if (!half.has(`${t}>${s}`)) nextOpen.set(t, s); }
        const extra: number[] = [];
        const done = new Set<number>();
        for (const start of nextOpen.keys()) {
          if (done.has(start)) continue;
          const loop: number[] = [];
          let cur: number | undefined = start;
          while (cur !== undefined && !done.has(cur) && loop.length < 400) { done.add(cur); loop.push(cur); cur = nextOpen.get(cur); }
          if (loop.length < 3 || cur !== start) continue;
          const centre = new THREE.Vector3();
          for (const i of loop) centre.add(P(i, v));
          centre.multiplyScalar(1 / loop.length);
          extra.push(centre.x, centre.y, centre.z);
          const ci = n + extra.length / 3 - 1;
          for (let t = 0; t < loop.length; t++) keep.push(loop[t], loop[(t + 1) % loop.length], ci);
        }
        if (extra.length) {
          const merged = new Float32Array(n * 3 + extra.length);
          merged.set(pos.array as Float32Array); merged.set(extra, n * 3);
          geo.setAttribute('position', new THREE.BufferAttribute(merged, 3));
          pos = geo.getAttribute('position') as THREE.BufferAttribute;
          n = pos.count;
        }
        geo.setIndex(keep);
        geo.computeVertexNormals();
      }
      relax((x, y, z) => Math.abs(x) > 0.06 && Math.abs(x) < 0.46 && y > H * 0.63 && y < H * 0.8 && z > zf + 0.08, 6, 0.5);
      pos.needsUpdate = true;
      geo.computeVertexNormals();
    }

    // ---- the tail. The generator made a stub hanging off the rump; the drawings show a
    // proper ringed tail with a cream tip. Press the stub flat into the rump and grow a
    // real one: a tapered tube with its own chain of bones, painted from the top picture.
    const TAIL_SEG = 5, TAIL_UP = TAIL_REST;
    const tailRoot = new THREE.Vector3(0, H * 0.4, zButt - 0.015);
    const tailDir = new THREE.Vector3(0, Math.sin(TAIL_UP), -Math.cos(TAIL_UP));
    const tailLen = H * 0.42;
    let zStub = bb.min.z;
    for (let s = 0; s < SL; s++) if (hi[s] - lo[s] > H * 0.17) { zStub = bb.min.z + (s / SL) * (bb.max.z - bb.min.z); break; }
    let tailS = new Float32Array(0);   // per vertex: -1 on the body, 0..1 along the tail
    {
      const index = geo.getIndex()!;
      const adj: number[][] = Array.from({ length: n }, () => []);
      for (let f = 0; f < index.count; f += 3) {
        const a = index.getX(f), b = index.getX(f + 1), c2 = index.getX(f + 2);
        adj[a].push(b, c2); adj[b].push(a, c2); adj[c2].push(a, b);
      }
      // the stub and the collar it grows out of: let that patch of skin relax until it is a
      // smooth membrane stretched across the rump (every point the average of its neighbours)
      const core = new THREE.Vector3();
      let coreN = 0;
      for (let i = 0; i < n; i++) { P(i, v); if (v.z < zStub - 0.05) { core.add(v); coreN++; } }
      core.multiplyScalar(1 / Math.max(1, coreN));
      const ids: number[] = [];
      for (let i = 0; i < n; i++) {
        P(i, v);
        if (v.z < zStub + 0.08 && Math.hypot(v.x - core.x, v.y - core.y) < H * 0.13 && adj[i].length) { ids.push(i); if (v.z < zStub) pos.setZ(i, zStub); }
      }
      const acc = new THREE.Vector3(), w = new THREE.Vector3();
      for (let r = 0; r < 240; r++) for (const i of ids) {
        acc.set(0, 0, 0);
        for (const j of adj[i]) acc.add(P(j, w));
        acc.multiplyScalar(1 / adj[i].length);
        pos.setXYZ(i, acc.x, acc.y, acc.z);
      }
      // a membrane is flat; a rump is round
      const mid = new THREE.Vector3();
      for (const i of ids) mid.add(P(i, v));
      mid.multiplyScalar(1 / Math.max(1, ids.length));
      let reach = 1e-3;
      for (const i of ids) { P(i, v); reach = Math.max(reach, Math.hypot(v.x - mid.x, v.y - mid.y)); }
      for (const i of ids) {
        P(i, v);
        const q = Math.hypot(v.x - mid.x, v.y - mid.y) / reach;
        pos.setZ(i, v.z - reach * 0.22 * Math.max(0, 1 - q * q));
      }

      // rings of the tube: a little thicker at the root, a plump rounded tip
      const RAD = 14, NR = 30, CAP = 4, S_CAP = 0.88, rBase = H * 0.052;
      const up = new THREE.Vector3(0, Math.cos(TAIL_UP), Math.sin(TAIL_UP));
      const rings: Array<[number, number]> = [];
      for (let j = 0; j < NR; j++) { const s = (j / (NR - 1)) * S_CAP; rings.push([s, rBase * (1 - 0.13 * smooth(0, 0.5, s) + 0.1 * smooth(0.62, S_CAP, s))]); }
      const rCap = rings[NR - 1][1];
      for (let m = 1; m <= CAP; m++) { const ph = ((m / (CAP + 1)) * Math.PI) / 2; rings.push([S_CAP + (1 - S_CAP) * Math.sin(ph), rCap * Math.cos(ph)]); }
      const tp: number[] = [], tuv: number[] = [], ts: number[] = [], ti: number[] = [];
      for (const [s, r] of rings) for (let k = 0; k < RAD; k++) {
        const th = (k / RAD) * Math.PI * 2, sn = Math.sin(th), cs = Math.cos(th);
        tp.push(tailRoot.x + sn * r, tailRoot.y + tailDir.y * tailLen * s + up.y * cs * r, tailRoot.z + tailDir.z * tailLen * s + up.z * cs * r);
        tuv.push(1 + s, sn); ts.push(s);
      }
      tp.push(tailRoot.x, tailRoot.y + tailDir.y * tailLen, tailRoot.z + tailDir.z * tailLen); tuv.push(2, 0); ts.push(1);
      const apex = rings.length * RAD;
      for (let j = 0; j < rings.length - 1; j++) for (let k = 0; k < RAD; k++) {
        const a = j * RAD + k, b = j * RAD + ((k + 1) % RAD), c2 = a + RAD, d = b + RAD;
        ti.push(a, b, c2, b, d, c2);
      }
      for (let k = 0; k < RAD; k++) ti.push((rings.length - 1) * RAD + k, (rings.length - 1) * RAD + ((k + 1) % RAD), apex);

      const merged = new Float32Array(n * 3 + tp.length);
      merged.set((pos.array as Float32Array).subarray(0, n * 3)); merged.set(tp, n * 3);
      const allIndex = Array.from(index.array as ArrayLike<number>).concat(ti.map((i) => i + n));
      for (const name of Object.keys(geo.attributes)) geo.deleteAttribute(name);
      geo.setAttribute('position', new THREE.BufferAttribute(merged, 3));
      geo.setIndex(allIndex);
      const first = n;
      pos = geo.getAttribute('position') as THREE.BufferAttribute;
      n = pos.count;
      const tailUV = new Float32Array(n * 2);
      tailUV.set(tuv, first * 2);
      geo.setAttribute('tailUV', new THREE.BufferAttribute(tailUV, 2));
      tailS = new Float32Array(n).fill(-1);
      tailS.set(ts, first);
      geo.computeVertexNormals();
    }

    // ---- sculpt a chin. The generator left none: right under the mouth the head is cut
    // off by one flat slope running back to the neck, so from any angle but straight on
    // the muzzle looks sliced. Find that slope and swell it into a rounded jaw. Its rim
    // (the neck crease below) stays where it is.
    // The same slope also tells the skin where the head ends: everything on it down to
    // the neck crease must turn with the head, or the mouth leaves the chin behind.
    const headMask = new Float32Array(n);
    {
      const sculpt = opts.chin !== false;
      const index = geo.getIndex()!;
      const nrm = geo.getAttribute('normal') as THREE.BufferAttribute;
      const adj: number[][] = Array.from({ length: n }, () => []);
      for (let f = 0; f < index.count; f += 3) {
        const a = index.getX(f), b = index.getX(f + 1), c2 = index.getX(f + 2);
        adj[a].push(b, c2); adj[b].push(a, c2); adj[c2].push(a, b);
      }
      const inS = new Uint8Array(n);
      const ids: number[] = [];
      for (let i = 0; i < n; i++) {
        P(i, v);
        if (v.y > H * 0.45 && v.y < H * 0.562 && v.z > zf - 0.02 && nrm.getY(i) < -0.15 && adj[i].length) { inS[i] = 1; ids.push(i); }
      }
      // how far each point of the slope is from the neck crease, measured along the surface
      // (the edge under the mouth is not a rim to keep: that is the edge being removed)
      const dist = new Float32Array(n).fill(1e9);
      const w = new THREE.Vector3();
      let queue: number[] = [];
      for (const i of ids) for (const j of adj[i]) {
        if (inS[j]) continue;
        P(j, w);
        if (w.y < H * 0.5 || w.z < zf + 0.02) { dist[i] = Math.min(dist[i], P(i, v).distanceTo(w) * 0.5); queue.push(i); }
      }
      while (queue.length) {
        const next: number[] = [];
        for (const i of queue) {
          P(i, v);
          for (const j of adj[i]) {
            if (!inS[j]) continue;
            const d = dist[i] + v.distanceTo(P(j, w));
            if (d < dist[j] - 1e-5) { dist[j] = d; next.push(j); }
          }
        }
        queue = next;
      }
      // how far forward the muzzle reaches just under the mouth, across the face
      const NB = 60, XW = 0.9, front = new Float32Array(NB).fill(-1e9);
      const bin = (x: number) => clamp(Math.floor(((x + XW) / (2 * XW)) * NB), 0, NB - 1);
      for (let i = 0; i < n; i++) { P(i, v); if (v.y > H * 0.55 && v.y < H * 0.585 && adj[i].length) front[bin(v.x)] = Math.max(front[bin(v.x)], v.z); }
      for (let r = 0; r < 3; r++) {
        const f2 = Float32Array.from(front);
        for (let b = 1; b < NB - 1; b++) if (f2[b] > -1e8 && f2[b - 1] > -1e8 && f2[b + 1] > -1e8) front[b] = (f2[b - 1] + 2 * f2[b] + f2[b + 1]) / 4;
      }
      // the jaw: straight down from the mouth at first, then tucking in towards the neck
      const DROP = opts.chinAmp ?? 0.2, yTop = H * 0.54, yBot = H * 0.458;
      for (const i of sculpt ? ids : []) {
        P(i, v);
        const f = front[bin(v.x)];
        if (f < -1e8) continue;
        const t = clamp((yTop - v.y) / (yTop - yBot), 0, 1);
        const target = f - DROP * Math.pow(t, 2.2);
        const k = smooth(0, 0.04, dist[i]) * (1 - smooth(0.45, 0.72, Math.abs(v.x)));
        if (target > v.z) pos.setXYZ(i, v.x, v.y, v.z + (target - v.z) * k);
      }
      // melt the hard edge the cut left under the mouth
      const soft = new Set<number>(ids);
      for (let ring = 0; ring < 2; ring++) for (const i of [...soft]) for (const j of adj[i]) { P(j, v); if (v.y < H * 0.575) soft.add(j); }
      const list = [...soft], acc = new THREE.Vector3();
      for (let r = 0; r < (sculpt ? 3 : 0); r++) {
        const next = list.map((i) => {
          acc.set(0, 0, 0);
          for (const j of adj[i]) acc.add(P(j, w));
          return P(i, new THREE.Vector3()).lerp(acc.multiplyScalar(1 / adj[i].length), 0.5);
        });
        list.forEach((i, t) => pos.setXYZ(i, next[t].x, next[t].y, next[t].z));
      }
      for (let i = 0; i < n; i++) {
        P(i, v);
        if (inS[i]) headMask[i] = smooth(0, 0.07, dist[i]);
        else if (v.z > zf + 0.12) headMask[i] = smooth(H * 0.5, H * 0.56, v.y);
      }
      pos.needsUpdate = true;
      geo.computeVertexNormals();
    }

    // ---- paint: projection of the reference renders
    const V = info.views;
    // every picture was rendered separately, so each gets its own scale: its cat is exactly as tall as the model
    const scaleOf = (view: ViewInfo) => (view.v1 - view.v0) / H;
    const scale = scaleOf(V.front);
    const cx = (bb.min.x + bb.max.x) / 2;
    // left picture: the cat looks left, so the nose is at u0 and paws[0] is the front paw
    // (the last landmark is the end of the rump, not the tip of the drawn tail: the tail has its own paint)
    const UL = [V.left.u0, V.left.paws[0], V.left.paws[V.left.paws.length - 1], V.left.bodyR, V.left.bodyR + 0.035];
    const UR = [V.right.u1, V.right.paws[V.right.paws.length - 1], V.right.paws[0], V.right.bodyL, V.right.bodyL - 0.035];
    const topEnd = V.top ? V.top.bodyEnd ?? (V.top.v0 + V.top.v1) / 2 : 0.5;
    const bw = V.back.u1 - V.back.u0, bh = V.back.v1 - V.back.v0;
    this.material = new THREE.ShaderMaterial({
      vertexShader: VERT, fragmentShader: FRAG,
      uniforms: {
        tFront: { value: tex[0] }, tBack: { value: tex[1] }, tLeft: { value: tex[2] }, tRight: { value: tex[3] },
        // eyes are drawn a little larger than the painted ones so nothing of those peeks out
        uEye: { value: (V.front.eyes ?? [{ u: 0.47, v: 0.4, rx: 0.036, ry: 0.031 }, { u: 0.6, v: 0.4, rx: 0.036, ry: 0.031 }]).map((e) => new THREE.Vector4(e.u, e.v, e.rx * 1.1, e.ry * 1.08)) },
        uLids: { value: new THREE.Vector4(0, 0, 0, 0) }, uGaze: { value: new THREE.Vector3(0, 0, 1) },
        uFront: { value: new THREE.Vector4((V.front.u0 + V.front.u1) / 2, scale, V.front.v1, cx) },
        uBack: { value: new THREE.Vector4((V.back.u0 + V.back.u1) / 2, scaleOf(V.back), V.back.v1, cx) },
        uSide: { value: new THREE.Vector4(V.left.v1, scaleOf(V.left), V.right.v1, scaleOf(V.right)) },
        tTop: { value: tex[4] ?? tex[0] },
        uTop: { value: new THREE.Vector4(V.top ? (V.top.u0 + V.top.u1) / 2 : 0.5, V.top ? (V.top.u1 - V.top.u0) / (bb.max.x - bb.min.x) : 1, V.top ? 1 : 0, H) },
        uZT: { value: [bb.max.z, zButt, zStub] },
        uVT: { value: V.top ? [V.top.v0, topEnd, topEnd + 0.02] : [0, 0.5, 1] },
        uZ: { value: [bb.max.z, zf, zh, zButt, zStub] },
        uTail: { value: new THREE.Vector4(V.top?.tail?.u ?? 0.5, V.top?.tail?.half ?? 0, topEnd + 0.012, (V.top?.v1 ?? 1) - 0.004) },
        // where this set of drawings has the tail lying over the rump, as fractions of the cat's box in the back picture
        uBackTail: { value: new THREE.Vector4(V.back.u0 + 0.51 * bw, 0.2165 * bw, V.back.v0 + 0.5 * bh, V.back.v0 + 0.885 * bh) },
        uUL: { value: UL }, uUR: { value: UR },
        uFace: { value: new THREE.Vector4(0, H * 0.69, zf + 0.16, 0) },
        uShell: { value: 0 }, uShellT: { value: 0 },
        uTint: { value: new THREE.Color(1, 1, 1) },
        uDebug: { value: opts.debug ? 1 : 0 },
      },
    });

    // ---- rig: bones from proportions
    const bodyY = H * 0.41, legTop = H * 0.3, knee = H * 0.15, mid = (zf + zh) / 2;
    const tailAt = (k: number) => tailRoot.clone().addScaledVector(tailDir, (tailLen * k) / TAIL_SEG);
    const headC = new THREE.Vector3(0, H * 0.72, zf + 0.1);
    const defs: Array<{ name: BoneName; parent: BoneName | null; at: THREE.Vector3; a?: THREE.Vector3; b?: THREE.Vector3; r?: number; sharp?: number }> = [
      { name: 'root', parent: null, at: new THREE.Vector3(0, bodyY, mid) },
      { name: 'hips', parent: 'root', at: new THREE.Vector3(0, bodyY, mid), a: new THREE.Vector3(0, bodyY, zButt + 0.2), b: new THREE.Vector3(0, bodyY, mid - 0.02), r: H * 0.2 },
      { name: 'chest', parent: 'root', at: new THREE.Vector3(0, bodyY, mid), a: new THREE.Vector3(0, bodyY, mid + 0.02), b: new THREE.Vector3(0, bodyY + 0.02, zf + 0.12), r: H * 0.2 },
      { name: 'head', parent: 'chest', at: new THREE.Vector3(0, H * 0.52, zf - 0.02), a: headC.clone().add(new THREE.Vector3(-0.2, 0, 0)), b: headC.clone().add(new THREE.Vector3(0.2, 0, 0)), r: H * 0.24 },
      { name: 'earL', parent: 'head', at: new THREE.Vector3(px * 1.15, H * 0.83, zf + 0.02), a: new THREE.Vector3(px * 1.2, H * 0.86, zf + 0.02), b: new THREE.Vector3(px * 1.45, H * 0.99, zf), r: H * 0.06 },
      { name: 'earR', parent: 'head', at: new THREE.Vector3(-px * 1.15, H * 0.83, zf + 0.02), a: new THREE.Vector3(-px * 1.2, H * 0.86, zf + 0.02), b: new THREE.Vector3(-px * 1.45, H * 0.99, zf), r: H * 0.06 },
      ...(([['fl', 1, zf, 'chest'], ['fr', -1, zf, 'chest'], ['hl', 1, zh, 'hips'], ['hr', -1, zh, 'hips']] as const).flatMap(([id, side, z, parent]) => [
        { name: `${id}U` as BoneName, parent: parent as BoneName, at: new THREE.Vector3(px * side, legTop, z), a: new THREE.Vector3(px * side, legTop - 0.03, z), b: new THREE.Vector3(px * side, knee, z), r: H * 0.085 },
        { name: `${id}L` as BoneName, parent: `${id}U` as BoneName, at: new THREE.Vector3(px * side, knee, z), a: new THREE.Vector3(px * side, knee, z), b: new THREE.Vector3(px * side, 0, z + 0.04), r: H * 0.085 },
      ])),
      // (thin volumes: the tail's own skin is assigned below, these only soften the rump around its root)
      ...Array.from({ length: TAIL_SEG }, (_, k) => ({ name: `tail${k + 1}` as BoneName, parent: (k ? `tail${k}` : 'hips') as BoneName, at: tailAt(k), a: tailAt(k), b: tailAt(k + 1), r: H * 0.03 })),
    ];
    const byName = new Map(defs.map((d) => [d.name, d]));
    for (const d of defs) {
      const b = new THREE.Bone();
      b.name = d.name;
      this.bones[d.name] = b;
      this.rest[d.name] = d.at.clone();
    }
    for (const d of defs) {
      const b = this.bones[d.name];
      if (d.parent) { this.bones[d.parent].add(b); b.position.copy(d.at).sub(byName.get(d.parent)!.at); }
      else b.position.copy(d.at);
    }

    // ---- skin: weights from "how deep inside each bone's volume is this vertex"
    const vol = defs.filter((d) => d.a);
    const W = new Float32Array(n * vol.length);
    for (let i = 0; i < n; i++) {
      P(i, v);
      for (let k = 0; k < vol.length; k++) {
        const d = vol[k];
        let q = capsuleDist(v, d.a!, d.b!) / d.r!;
        // the head is a flattened ball, not a sausage: measure it as an ellipsoid
        if (d.name === 'head') q = Math.hypot((v.x - headC.x) / (H * 0.33), (v.y - headC.y) / (H * 0.27), (v.z - headC.z) / (H * 0.25));
        W[i * vol.length + k] = 1 / (Math.pow(q, 9) + 1e-4);
      }
    }
    // soften the seams: a few rounds of averaging with neighbours
    const idx = geo.getIndex()!;
    const nbr: number[][] = Array.from({ length: n }, () => []);
    for (let f = 0; f < idx.count; f += 3) {
      const a = idx.getX(f), b = idx.getX(f + 1), c = idx.getX(f + 2);
      nbr[a].push(b, c); nbr[b].push(a, c); nbr[c].push(a, b);
    }
    const norm = (arr: Float32Array) => {
      for (let i = 0; i < n; i++) {
        let s = 0;
        for (let k = 0; k < vol.length; k++) s += arr[i * vol.length + k];
        for (let k = 0; k < vol.length; k++) arr[i * vol.length + k] /= s || 1;
      }
    };
    norm(W);
    let cur = W;
    for (let it = 0; it < 5; it++) {
      const next = new Float32Array(cur.length);
      for (let i = 0; i < n; i++) {
        const ns = nbr[i];
        for (let k = 0; k < vol.length; k++) {
          let s = cur[i * vol.length + k] * 2;
          for (const j of ns) s += cur[j * vol.length + k] / ns.length * 2;
          next[i * vol.length + k] = s / 4;
        }
      }
      cur = next;
    }
    norm(cur);
    // the tail's skin follows its own bones, two neighbours sharing every joint so it bends as a curve
    {
      const kTail = Array.from({ length: TAIL_SEG }, (_, k) => vol.findIndex((d) => d.name === `tail${k + 1}`));
      for (let i = 0; i < n; i++) {
        const s = tailS[i];
        if (!(s >= 0)) continue;
        for (let k = 0; k < vol.length; k++) cur[i * vol.length + k] = 0;
        const f = Math.min(s * TAIL_SEG, TAIL_SEG - 1e-4), b = Math.floor(f), fr = f - b;
        const prev = fr < 0.35 && b > 0 ? 0.5 * (1 - fr / 0.35) : 0;
        const next = fr > 0.65 && b < TAIL_SEG - 1 ? 0.5 * ((fr - 0.65) / 0.35) : 0;
        cur[i * vol.length + kTail[b]] = 1 - prev - next;
        if (prev) cur[i * vol.length + kTail[b - 1]] = prev;
        if (next) cur[i * vol.length + kTail[b + 1]] = next;
      }
    }
    // the jaw and chin sit right above the chest, so the chest's volume claims them; hand them back to the head
    if (opts.jaw !== false) {
      const kHead = vol.findIndex((d) => d.name === 'head');
      for (let i = 0; i < n; i++) {
        const m = headMask[i];
        if (m <= 0) continue;
        for (let k = 0; k < vol.length; k++) cur[i * vol.length + k] *= 1 - m;
        cur[i * vol.length + kHead] += m;
      }
    }
    const skinIndex = new Uint16Array(n * 4), skinWeight = new Float32Array(n * 4);
    const boneList = BONES.map((b) => this.bones[b]);
    const volBone = vol.map((d) => BONES.indexOf(d.name));
    for (let i = 0; i < n; i++) {
      const row = Array.from({ length: vol.length }, (_, k) => [cur[i * vol.length + k], k] as [number, number]).sort((a, b) => b[0] - a[0]).slice(0, 4);
      const s = row.reduce((t, r) => t + r[0], 0) || 1;
      row.forEach((r, j) => { skinIndex[i * 4 + j] = volBone[r[1]]; skinWeight[i * 4 + j] = r[0] / s; });
    }
    geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndex, 4));
    geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeight, 4));

    // ---- depth cue: how deep each point sits in a crease. Compare the surface with a
    // heavily smoothed copy of itself; where the smooth copy bulges out past the real
    // surface, that point is in a fold (neck, between the legs, ear roots) and gets shade.
    {
      let sm = Float32Array.from(pos.array as Float32Array);
      for (let it = 0; it < 14; it++) {
        const next = new Float32Array(sm.length);
        for (let i = 0; i < n; i++) {
          const ns = nbr[i];
          if (!ns.length) { next[i * 3] = sm[i * 3]; next[i * 3 + 1] = sm[i * 3 + 1]; next[i * 3 + 2] = sm[i * 3 + 2]; continue; }
          let x = 0, y = 0, z = 0;
          for (const j of ns) { x += sm[j * 3]; y += sm[j * 3 + 1]; z += sm[j * 3 + 2]; }
          next[i * 3] = (sm[i * 3] + x / ns.length) / 2; next[i * 3 + 1] = (sm[i * 3 + 1] + y / ns.length) / 2; next[i * 3 + 2] = (sm[i * 3 + 2] + z / ns.length) / 2;
        }
        sm = next;
      }
      const nrm = geo.getAttribute('normal') as THREE.BufferAttribute;
      let ao = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        const depth = (sm[i * 3] - pos.getX(i)) * nrm.getX(i) + (sm[i * 3 + 1] - pos.getY(i)) * nrm.getY(i) + (sm[i * 3 + 2] - pos.getZ(i)) * nrm.getZ(i);
        ao[i] = 1 - clamp(depth / 0.035, 0, 1) * 0.5;
      }
      for (let it = 0; it < 3; it++) {
        const next = new Float32Array(n);
        for (let i = 0; i < n; i++) { let s = ao[i]; for (const j of nbr[i]) s += ao[j]; next[i] = s / (nbr[i].length + 1); }
        ao = next;
      }
      geo.setAttribute('ao', new THREE.Float32BufferAttribute(ao, 1));
    }

    const skeleton = new THREE.Skeleton(boneList);
    const mesh = new THREE.SkinnedMesh(geo, this.material);
    mesh.add(this.bones.root);
    mesh.bind(skeleton);
    mesh.frustumCulled = false;
    mesh.castShadow = true;          // only the body: the fur shells and whiskers throw none
    this.group.add(mesh);

    // ---- whiskers: real ones, thin and tapered, rooted on the muzzle and riding the head bone
    {
      const surfaceZ = (x: number, y: number) => {
        let z = zf;
        for (let i = 0; i < n; i++) { P(i, v); if (Math.abs(v.x - x) < 0.04 && Math.abs(v.y - y) < 0.04 && v.z > z) z = v.z; }
        return z;
      };
      const mat = new THREE.MeshBasicMaterial({ color: 0xfff6ea, transparent: true, opacity: 0.9 });
      // root x, root y (× height), then how far the tip goes sideways / up / back
      const defs: Array<[number, number, number, number, number]> = [
        [0.18, 0.628, 0.36, 0.07, -0.1], [0.2, 0.61, 0.42, -0.02, -0.13], [0.18, 0.592, 0.35, -0.11, -0.1],
      ];
      for (const side of [1, -1]) {
        const pivot = new THREE.Vector3(0.17 * side, H * 0.608, surfaceZ(0.17 * side, H * 0.608) - 0.03);
        const g = new THREE.Group();
        g.position.copy(pivot).sub(this.rest.head);
        for (const [bx, by, dx, dy2, dz] of defs) {
          const root = new THREE.Vector3(bx * side, H * by, surfaceZ(bx * side, H * by) - 0.02).sub(pivot);
          const tipP = root.clone().add(new THREE.Vector3(dx * side, dy2, dz));
          const midP = root.clone().lerp(tipP, 0.5).add(new THREE.Vector3(0, 0.045, 0.06));
          const curve = new THREE.QuadraticBezierCurve3(root, midP, tipP);
          const SEG = 14, RAD = 5;
          const tube = new THREE.TubeGeometry(curve, SEG, 0.0042, RAD, false);
          const tp = tube.getAttribute('position') as THREE.BufferAttribute;
          const centre = new THREE.Vector3(), q = new THREE.Vector3();
          for (let i = 0; i <= SEG; i++) {
            curve.getPointAt(i / SEG, centre);
            for (let j = 0; j <= RAD; j++) {
              const k = i * (RAD + 1) + j;
              q.fromBufferAttribute(tp, k).sub(centre).multiplyScalar(1 - 0.85 * (i / SEG)).add(centre);
              tp.setXYZ(k, q.x, q.y, q.z);
            }
          }
          g.add(new THREE.Mesh(tube, mat));
        }
        this.bones.head.add(g);
        this.whiskers.push(g);
      }
    }

    // ---- fur: a few translucent shells give the silhouette a felted fuzz
    const shells = opts.shells ?? 0;
    for (let s = 1; s <= shells; s++) {
      const m = this.material.clone();
      // clones share textures but need their own shell uniforms
      m.uniforms.uShell = { value: (s / shells) * H * 0.014 };
      m.uniforms.uShellT = { value: s / shells };
      m.transparent = true; m.depthWrite = false;
      const sm = new THREE.SkinnedMesh(geo, m);
      sm.bind(skeleton, mesh.bindMatrix);
      sm.frustumCulled = false; sm.renderOrder = s;
      this.group.add(sm);
      this.shells.push(sm);
    }
  }

  private eachMaterial(fn: (m: THREE.ShaderMaterial) => void) {
    fn(this.material);
    for (const s of this.shells) fn(s.material as THREE.ShaderMaterial);
  }
  /** How many of the fur shells to draw (0 = none), spread evenly through the coat's depth. */
  setFur(layers: number) {
    const n = this.shells.length;
    this.shells.forEach((m, i) => { m.visible = Math.round(((i + 1) * layers) / n) !== Math.round((i * layers) / n); });
  }
  setTint(r: number, g: number, b: number) { this.eachMaterial((m) => (m.uniforms.uTint.value as THREE.Color).setRGB(r, g, b)); }

  // ------------------------------------------------------------------ control
  setPose(name: PoseName, seconds = 0.6) {
    if (name === this.poseName) return;
    this.from = this.current();
    this.to = POSES[name];
    this.poseName = name;
    this.blend = 0;
    this.blendSpeed = 1 / Math.max(0.05, seconds);
  }
  /** Where the head turns: -1..1 (left/right from the viewer), -1..1 (up/down). */
  look(nx: number, ny: number) { this.lookTX = clamp(nx, -1, 1); this.lookTY = clamp(ny, -1, 1); }
  /** Turn the whole body (radians, 0 = facing the camera). */
  face(yaw: number) { this.yawTarget = yaw; }
  setWalking(on: boolean) { this.walkTarget = on ? 1 : 0; }
  hop(dir = 0) { this.jump = 0; this.jumpDir = dir; }
  boop() { this.squash = 0; }

  private current(): Pose {
    const e = (t: number) => t * t * (3 - 2 * t);
    const k = e(clamp(this.blend, 0, 1));
    const out: Pose = { y: lerp(this.from.y ?? 0, this.to.y ?? 0, k), z: lerp(this.from.z ?? 0, this.to.z ?? 0, k) };
    for (const b of BONES) {
      const a = this.from[b] ?? [0, 0, 0], c = this.to[b] ?? [0, 0, 0];
      out[b] = [lerp(a[0], c[0], k), lerp(a[1], c[1], k), lerp(a[2], c[2], k)];
    }
    return out;
  }

  // ------------------------------------------------------------------ frame
  update(dt: number) {
    dt = Math.min(dt, 0.1);
    this.t += dt;
    const t = this.t;
    this.blend = Math.min(1, this.blend + dt * this.blendSpeed);
    const p = this.current();
    const ease = (cur: number, target: number, rate: number) => cur + (target - cur) * (1 - Math.exp(-dt * rate));
    this.walk = ease(this.walk, this.walkTarget, 9);
    this.lookX = ease(this.lookX, this.lookTX, 7);
    this.lookY = ease(this.lookY, this.lookTY, 7);
    let dy = this.yawTarget - this.yaw;
    dy = Math.atan2(Math.sin(dy), Math.cos(dy));
    this.yaw += dy * (1 - Math.exp(-dt * 7));
    for (const k of ['closed', 'happy', 'angry', 'half', 'pupil'] as const) this.eyesNow[k] = ease(this.eyesNow[k], this.eyes[k], k === 'pupil' ? 5 : 10);

    const R: Record<string, Rot> = {};
    for (const b of BONES) R[b] = [...(p[b] as Rot)] as Rot;
    let y = p.y ?? 0;
    const lying = this.poseName === 'lie';
    const w = this.walk;

    // breathing
    const breath = Math.sin(t * (lying ? 1.5 : 2.1));
    R.chest[0] += breath * 0.012;
    y += breath * 0.006 * (1 - w);

    // walk cycle: diagonal pairs of legs, a little bounce and sway
    if (w > 0.001) {
      this.walkPhase += dt * 11;
      const ph = this.walkPhase, s = Math.sin(ph), c = Math.sin(ph + Math.PI);
      const A = 0.62 * w;
      R.flU[0] += s * A; R.hrU[0] += s * A; R.frU[0] += c * A; R.hlU[0] += c * A;
      R.flL[0] += Math.max(0, -Math.cos(ph)) * 0.7 * w; R.hrL[0] += Math.max(0, -Math.cos(ph)) * 0.7 * w;
      R.frL[0] += Math.max(0, Math.cos(ph)) * 0.7 * w; R.hlL[0] += Math.max(0, Math.cos(ph)) * 0.7 * w;
      y += Math.abs(Math.sin(ph)) * 0.035 * w;
      R.root[2] += Math.sin(ph) * 0.045 * w;
      R.hips[1] += Math.sin(ph) * 0.09 * w; R.chest[1] -= Math.sin(ph) * 0.07 * w;
      R.head[0] += Math.sin(ph * 2) * 0.03 * w;
    }

    // tail: a wave travelling from the root to the tip — lazy when calm, lashing when cross
    const e = this.tailEnergy, sp = 1.5 + e * 8;
    const flick = Math.pow(Math.max(0, Math.sin(t * 0.83 + 1.3)), 14);   // now and then the tip twitches by itself
    for (let k = 1; k <= 5; k++) {
      const b = R['tail' + k], a = (0.02 + 0.028 * k) * (1 + e * 3.2);
      b[1] += Math.sin(t * sp - k * 0.75) * a + (k >= 4 ? flick * 0.22 * (k - 3) : 0);
      b[0] += Math.sin(t * sp * 0.5 - k * 0.6) * a * 0.3;
    }
    R.tail1[1] -= Math.sin(this.walkPhase) * 0.14 * w;                    // counter-sway while walking

    // head follows the finger; idle tilt
    const lookK = lying ? 0.25 : 1;
    R.head[1] += this.lookX * 0.55 * lookK;
    R.head[0] += this.lookY * 0.3 * lookK;
    R.head[2] += Math.sin(t * 0.7) * 0.035 - this.lookX * 0.08 * lookK;
    R.chest[1] += this.lookX * 0.1 * lookK;

    // ears: occasional flick
    if (t > this.earAt) { this.earT = 0; this.earSide = Math.random() < 0.5 ? 1 : -1; this.earAt = t + 2.5 + Math.random() * 5; }
    if (this.earT >= 0) {
      this.earT += dt * 6;
      const f = Math.sin(Math.min(this.earT, 1) * Math.PI) * 0.35;
      (this.earSide > 0 ? R.earL : R.earR)[2] += f * this.earSide;
      if (this.earT >= 1) this.earT = -1;
    }

    // whiskers sway a little, sweep forward when angry
    this.whiskers.forEach((g, i) => {
      const sd = i === 0 ? 1 : -1;
      g.rotation.y = sd * (Math.sin(t * 1.9 + i) * 0.03 - this.eyesNow.angry * 0.2 + w * Math.sin(this.walkPhase * 2) * 0.03);
      g.rotation.z = sd * Math.sin(t * 1.3 + i * 2) * 0.025;
    });

    // blink: a real eyelid coming down — quick to close, a touch slower to open, sometimes twice
    if (t > this.blinkAt && this.eyes.closed < 0.5 && this.eyes.happy < 0.5) {
      this.blinkT = 0;
      this.blinkAt = t + (Math.random() < 0.18 ? 0.34 : 2.4 + Math.random() * 3.8);
    }
    let blink = 0;
    if (this.blinkT >= 0) {
      this.blinkT += dt / 0.2;
      const b = Math.min(this.blinkT, 1);
      blink = b < 0.4 ? b / 0.4 : 1 - (b - 0.4) / 0.6;
      blink = blink * blink * (3 - 2 * blink);
      if (this.blinkT >= 1) this.blinkT = -1;
    }
    // the gaze follows the head's target, plus tiny darting movements so it never sits dead still
    if (t > this.saccadeAt) {
      this.saccade = [(Math.random() - 0.5) * 0.3, (Math.random() - 0.5) * 0.2];
      this.saccadeAt = t + 0.9 + Math.random() * 2.6;
    }
    this.gazeX = ease(this.gazeX, clamp(this.lookX * 0.9 + this.saccade[0], -1, 1), 18);
    this.gazeY = ease(this.gazeY, clamp(this.lookY * 0.9 + this.saccade[1], -1, 1), 18);
    const E = this.eyesNow;
    const shut = Math.max(E.closed, E.happy);
    const upper = Math.max(shut, blink, E.half * 0.55);
    const lower = Math.max(shut, blink, E.angry * 0.2, E.half * 0.12);
    this.eachMaterial((m) => {
      (m.uniforms.uLids.value as THREE.Vector4).set(upper, lower, E.happy, E.angry * (1 - shut));
      (m.uniforms.uGaze.value as THREE.Vector3).set(this.gazeX, this.gazeY, E.pupil);
    });

    // hop / pounce and squash
    let sx = 1, sy = 1, jx = 0;
    if (this.jump >= 0) {
      this.jump += dt * 2.2;
      const j = Math.min(this.jump, 1);
      y += Math.sin(j * Math.PI) * 0.42;
      jx = Math.sin(j * Math.PI) * 0.3 * this.jumpDir;
      R.root[0] += Math.sin(j * Math.PI * 2) * -0.28;
      const land = j > 0.85 ? (j - 0.85) / 0.15 : 0;
      sy *= 1 - Math.sin(land * Math.PI) * 0.1; sx *= 1 + Math.sin(land * Math.PI) * 0.08;
      if (this.jump >= 1) this.jump = -1;
    }
    if (this.squash >= 0) {
      this.squash += dt * 3.2;
      const q = Math.min(this.squash, 1), k = Math.sin(q * Math.PI * 2) * (1 - q);
      sy *= 1 - k * 0.12; sx *= 1 + k * 0.1;
      if (this.squash >= 1) this.squash = -1;
    }
    if (this.shiver > 0) jx += Math.sin(t * 70) * 0.004 * this.shiver;

    for (const b of BONES) this.bones[b].rotation.set(R[b][0], R[b][1], R[b][2]);
    this.bones.root.position.set(this.rest.root.x + jx, this.rest.root.y + y, this.rest.root.z + (p.z ?? 0));
    this.group.rotation.y = this.yaw;
    this.group.scale.set(sx, sy, sx);
  }
}
