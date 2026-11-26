// The cat's material. Its fur colour comes from one painted texture (the atlas baked by
// `npm run cat`, models/cat/paint.py); on top of it the shader draws what has to move — the
// eyes with their lids, pupils and catch-lights — and adds soft light, crease shade, a plush
// sheen at the outline and, on the fur shells, fine strands along the silhouette.

export const VERT = /* glsl */ `
#include <common>
#include <skinning_pars_vertex>
varying vec3 vRest;
varying vec3 vRestN;
varying vec3 vN;
varying vec3 vView;
varying float vAO;
varying vec2 vUv;
attribute float ao;
uniform float uShell;
void main() {
  vAO = ao;
  vUv = uv;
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

export const FRAG = /* glsl */ `
precision highp float;
varying vec3 vRest;
varying vec3 vRestN;
varying vec3 vN;
varying vec3 vView;
varying float vAO;
varying vec2 vUv;
uniform sampler2D tAtlas;
uniform vec4 uFront;             // how the front picture lay over the cat: (centre u, scale, v at the paws, centre x); the eyes keep their place in it
uniform vec4 uFace;              // centre of the face patch (x, y, z where it starts)
uniform vec4 uEye[2];            // each eye in the front picture: (u, v from top, half-width, half-height)
uniform vec3 uLid[8];            // per eye, the fur just outside it: above, below, on the nose side, on the outer side
uniform vec4 uLids;              // (upper lid 0..1, lower lid 0..1, smile 0..1, angry 0..1)
uniform vec3 uGaze;              // (look x, look y, pupil size)
uniform float uHeight;           // the cat's height
uniform float uShellT;           // 0 = skin, 0..1 = fur shell layer
uniform vec3 uTint;
uniform float uDebug;

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }

// One eye, drawn over the painted face so it stays crisp at any size and can move.
// t = position in the front picture (v from the top), side = +1 / -1 (which way the nose is).
vec3 drawEye(vec3 base, vec2 t, vec4 e, float side, vec3 cT, vec3 cB, vec3 cI, vec3 cO) {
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

  // ---- lid skin: the coat colour just outside the eye on four sides, blended across the
  // opening, so the lid matches the fur it grows out of on every edge
  vec2 nq = vec2(xn, q.y);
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

void main() {
  vec3 n = normalize(vRestN);
  vec3 p = vRest;
  vec3 col = texture2D(tAtlas, vUv).rgb;
  // the eyes, only on the face (the front picture's place reaches through the whole head)
  vec3 fq = (p - uFace.xyz) / vec3(0.46, 0.34, 1.0);
  float face = (1.0 - smoothstep(0.75, 1.0, length(fq.xy))) * smoothstep(0.0, 0.1, fq.z);
  if (face > 0.0) {
    vec2 tF = vec2(uFront.x + (p.x - uFront.w) * uFront.y, uFront.z - p.y * uFront.y);
    col = drawEye(col, tF, uEye[0], 1.0, uLid[0], uLid[1], uLid[2], uLid[3]);
    col = drawEye(col, tF, uEye[1], -1.0, uLid[4], uLid[5], uLid[6], uLid[7]);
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
  float chin = smoothstep(0.05, -0.35, n.y) * smoothstep(uHeight * 0.43, uHeight * 0.47, p.y)
    * (1.0 - smoothstep(uHeight * 0.585, uHeight * 0.615, p.y)) * step(uFace.z - 0.45, p.z);
  col *= mix(shade, 1.04, chin * 0.9);
  col = mix(vec3(dot(col, vec3(0.3, 0.59, 0.11))), col, 1.07);
  col += vec3(1.0, 0.85, 0.62) * rim * 0.16;          // plush sheen at grazing angles
  col *= uTint;
  if (uDebug > 0.5) col = vec3(0.82) * (0.25 + 0.75 * max(dot(N, normalize(vec3(0.3, 0.75, 0.6))), 0.0));   // clay: shape only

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
