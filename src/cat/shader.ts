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
uniform float uShellT;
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
  // fur shells stand off the skin; the outer ones also sag down and back, so tufts lean like combed fur
  transformed += normalize(objectNormal) * uShell + vec3(0.0, -0.45, -0.3) * uShell * uShellT;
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
uniform vec4 uMouth;             // the mouth in the front picture: (u, v where the lips part, half-width to the corners, how far the lip arcs dip)
uniform vec4 uMouthOpen;         // (open 0..1, round 0 … wide 1, tongue out 0..1, —)
uniform float uHeight;           // the cat's height
uniform float uShellT;           // 0 = skin, 0..1 = fur shell layer
uniform float uFurScale;         // atlas UVs → fur strands (set from the atlas's density: strands are the same size all over the cat)
uniform vec3 uTint;
uniform float uDebug;

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}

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

// The open mouth, drawn over the painted one (the jaw bone stretches the skin under it as it
// drops, so the opening grows with the muzzle). The upper edge is the painted lip line — down from
// where the lips part, out along the two arcs to the corners; the lower lip comes down from it.
// Inside: a dark throat, the tongue rising from the lower jaw, two little fangs from the upper lip.
// The tongue can also come out past the lower lip (licking, a forgotten tip).
const float MOUTH_DEPTH = 0.05;  // how far the lower lip comes down at its widest, in front-picture units
vec3 drawMouth(vec3 base, vec2 t) {
  float open = uMouthOpen.x, wide = uMouthOpen.y, tongue = uMouthOpen.z;
  if (open < 0.005 && tongue < 0.005) return base;
  vec2 d = t - uMouth.xy;
  float x = d.x / uMouth.z, ax = abs(x);
  float yTop = uMouth.w * 4.0 * min(ax, 1.0) * (1.0 - min(ax, 1.0));
  float w = mix(0.55, 0.95, wide);                       // the opening's half-width, as a share of the mouth's
  float xo = ax / w;
  float H = MOUTH_DEPTH * open * mix(1.0, 0.82, wide);
  float yBot = yTop + H * sqrt(max(0.0, 1.0 - xo * xo));
  float aa = 0.0016;
  float inSide = 1.0 - smoothstep(0.96, 1.0, xo);
  float m = smoothstep(yTop - aa, yTop + aa, d.y) * (1.0 - smoothstep(yBot - aa, yBot + aa, d.y)) * inSide * step(0.0005, H);
  float depth = clamp((d.y - yTop) / max(H, 1e-4), 0.0, 1.0);
  vec3 inner = mix(vec3(0.15, 0.035, 0.045), vec3(0.42, 0.12, 0.13), depth);
  // the tongue: a rounded pink mound on the lower jaw, a groove down its middle
  vec2 tq = vec2(x / (0.6 * w), (d.y - yBot) / (H * 0.6 + 1e-4));
  float tg = 1.0 - smoothstep(0.88, 1.0, length(tq));
  vec3 tcol = vec3(0.93, 0.5, 0.55) * (0.86 + 0.14 * (1.0 - abs(tq.x))) * (1.0 - 0.14 * (1.0 - smoothstep(0.0, 0.14, abs(tq.x))));
  inner = mix(inner, tcol, tg);
  // the fangs, once it is open enough to show them
  float teeth = smoothstep(0.22, 0.42, open);
  float L = min(0.016, H * 0.42);
  for (int k = 0; k < 2; k++) {
    float fx = (x - (k == 0 ? 1.0 : -1.0) * 0.6 * w) / 0.12;
    float tooth = (1.0 - smoothstep(0.85, 1.0, abs(fx))) * (1.0 - smoothstep(-aa, aa, d.y - (yTop + L * (1.0 - abs(fx)))));
    inner = mix(inner, vec3(0.97, 0.95, 0.9), tooth * teeth);
  }
  vec3 col = mix(base, inner, m);
  // the lower lip's rim
  float rim = (1.0 - smoothstep(0.0012, 0.0032, abs(d.y - yBot))) * inSide * smoothstep(0.03, 0.12, open);
  col = mix(col, vec3(0.3, 0.13, 0.11), rim * 0.85);
  // the tongue out over the lower lip
  vec2 bq = vec2(x / 0.3, (d.y - yBot - 0.004 * tongue) / (0.013 * tongue + 1e-4));
  float blep = (1.0 - smoothstep(0.85, 1.0, length(bq))) * smoothstep(-aa, aa, d.y - yBot + 0.002) * smoothstep(0.02, 0.12, tongue);
  col = mix(col, vec3(0.93, 0.5, 0.55) * (0.9 + 0.1 * (1.0 - abs(bq.x))), blep);
  return col;
}

void main() {
  vec3 n = normalize(vRestN);
  vec3 p = vRest;
  vec3 col = texture2D(tAtlas, vUv).rgb;
  // the eyes, only on the face (the front picture's place reaches through the whole head)
  vec3 fq = (p - uFace.xyz) / vec3(0.46, 0.34, 1.0);
  float face = (1.0 - smoothstep(0.75, 1.0, length(fq.xy))) * smoothstep(0.0, 0.1, fq.z);
  float nearEye = 9.0;             // distance to the nearer eye, 1 = on its outline
  float onMouth = 0.0;             // 1 where the open mouth may be drawn
  if (face > 0.0) {
    vec2 tF = vec2(uFront.x + (p.x - uFront.w) * uFront.y, uFront.z - p.y * uFront.y);
    for (int k = 0; k < 2; k++) {
      vec2 q = (tF - uEye[k].xy) / uEye[k].w;
      nearEye = min(nearEye, length(vec2(q.x / (uEye[k].z / uEye[k].w), q.y)));
    }
    col = drawEye(col, tF, uEye[0], 1.0, uLid[0], uLid[1], uLid[2], uLid[3]);
    col = drawEye(col, tF, uEye[1], -1.0, uLid[4], uLid[5], uLid[6], uLid[7]);
    col = drawMouth(col, tF);
    vec2 dm = tF - uMouth.xy;
    onMouth = step(0.005, uMouthOpen.x + uMouthOpen.z) * step(abs(dm.x), uMouth.z * 1.05) * step(-0.006, dm.y) * step(dm.y, MOUTH_DEPTH + 0.03);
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
    // no fur over the eyes: each shell would draw them again, a little offset
    if (nearEye < 1.35 || onMouth > 0.5) discard;
    // Fur, as a stack of shells. Each shell keeps the points where the fur is taller than the
    // shell's height: near the skin almost everywhere, further out only the tips of the longest
    // tufts, so the outline thins out softly instead of ending in a hard edge. The height is
    // tufts (clumps a few strands across) with single strands in them, in the atlas's UVs so
    // nothing swims or jumps where the surface turns. Edges are smoothed over one pixel, so
    // strands far smaller than a pixel blend into a haze rather than flicker as noise.
    vec2 sp = vUv * uFurScale;
    vec2 ci = floor(sp), cf = fract(sp) - 0.5;
    vec2 jit = (vec2(hash(ci + 3.1), hash(ci + 7.7)) - 0.5) * 0.5;
    float strand = (0.55 + 0.45 * hash(ci)) * (1.0 - smoothstep(0.15, 0.5, length(cf - jit)));
    float tuft = vnoise(sp * 0.28) * 0.75 + vnoise(sp * 0.07) * 0.25;
    float height = tuft * 0.6 + strand * 0.55;
    float aa = fwidth(height) + 0.03;
    float cover = smoothstep(uShellT - aa, uShellT + aa, height);
    // facing the camera, shells lie flat over the painted fur and would only blur it (and the
    // eyes): fur shows where the surface turns away, as it does on a plush toy's outline
    float ndv = max(dot(N, V), 0.0);
    float edge = 1.0 - smoothstep(0.12, 0.6, ndv);
    alpha = cover * edge * (1.0 - 0.45 * uShellT);
    if (alpha < 0.03) discard;
    col *= mix(0.8, 1.1, uShellT) * (0.94 + 0.12 * hash(ci + 5.3));   // shaded at the roots, lighter at the tips
  }
  gl_FragColor = vec4(col, alpha);
}`;
