// Playing the cat's animation clips (made in Blender, models/cat/clips.py, shipped in cat.glb).
// Cat3D decides how much of each clip shows (weights that add up to one); this samples every
// clip with a weight at its own time and blends the bones, writing the whole skeleton fresh
// each frame. The procedural layers Cat3D adds afterwards (breathing, the tail's sway, looking
// at the finger) therefore always start from the clips and never pile up from frame to frame.
// (three's AnimationMixer is not used: it writes a bone only when its own result changes, so a
// skeleton touched after it would keep the touches.)

import * as THREE from 'three';

interface Channel { bone: THREE.Bone; kind: 'quaternion' | 'position'; at: THREE.Interpolant }
interface Clip { duration: number; time: number; held: boolean; rate: number; channels: Channel[] }

export function createClipPlayer(clips: THREE.AnimationClip[], bones: THREE.Bone[]) {
  const byName = new Map(bones.map((b) => [b.name, b]));
  const rest = new Map(bones.map((b) => [b, { q: b.quaternion.clone(), p: b.position.clone() }]));
  const all = new Map<string, Clip>();
  for (const clip of clips) {
    const channels: Channel[] = [];
    for (const track of clip.tracks) {
      const [node, prop] = track.name.split('.');
      const bone = byName.get(node);
      // (every track has createInterpolant — set by its constructor — but three's types leave it out)
      const sampler = track as THREE.KeyframeTrack & { createInterpolant(): THREE.Interpolant };
      if (bone && (prop === 'quaternion' || prop === 'position')) channels.push({ bone, kind: prop, at: sampler.createInterpolant() });
    }
    all.set(clip.name, { duration: clip.duration, time: 0, held: false, rate: 1, channels });
  }
  const acc = new Map<THREE.Bone, { q: THREE.Quaternion; p: THREE.Vector3; wq: number; wp: number }>();
  for (const b of bones) acc.set(b, { q: new THREE.Quaternion(), p: new THREE.Vector3(), wq: 0, wp: 0 });
  const q = new THREE.Quaternion(), p = new THREE.Vector3();

  return {
    has: (name: string) => all.has(name),
    names: () => [...all.keys()],
    /** How long a clip is (s). */
    duration: (name: string) => all.get(name)?.duration ?? 0,
    /** Play a running clip faster or slower (the run, matched to how fast the cat really goes). */
    setRate(name: string, rate: number) { const c = all.get(name); if (c) c.rate = rate; },
    /** Run a clip from its start (a sequence such as the stretch should begin at the beginning). */
    restart(name: string) {
      const c = all.get(name);
      if (c) { c.time = 0; c.held = false; }
    },
    /** One-shots: hold the clip at this point (0..1) instead of letting it run. */
    seek(name: string, t: number) {
      const c = all.get(name);
      if (!c) return;
      c.held = true;
      c.time = Math.max(0, Math.min(1, t)) * c.duration;
    },
    /**
     * Pose the skeleton: each clip at its weight (missing names count as 0); running clips move
     * on by dt. With `lead`, the clip being blended in does not arrive everywhere at once: each
     * bone starts later by its own share of the blend (overlap — the body leads, the head, ears
     * and tail follow) and eases in and out.
     */
    apply(weights: Readonly<Record<string, number>>, dt: number, lead?: { clip: string; delay: (bone: string) => number }) {
      for (const a of acc.values()) { a.wq = 0; a.wp = 0; a.p.set(0, 0, 0); }
      let total = 0;
      for (const w of Object.values(weights)) total += Math.max(0, w);
      const r = lead && total > 0 ? (weights[lead.clip] ?? 0) / total : 1;
      const shaped = lead && r > 0 && r < 1;
      for (const [name, c] of all) {
        if (!c.held && c.duration > 0) c.time = (c.time + dt * c.rate) % c.duration;
        const w = weights[name] ?? 0;
        if (w <= 0) continue;
        for (const ch of c.channels) {
          let wb = w;
          if (shaped) {
            const d = lead!.delay(ch.bone.name), x = Math.max(0, Math.min(1, (r - d) / (1 - d))), rb = x * x * (3 - 2 * x);
            wb = name === lead!.clip ? (w * rb) / r : (w * (1 - rb)) / (1 - r);
            if (wb <= 0) continue;
          }
          const v = ch.at.evaluate(c.time), a = acc.get(ch.bone)!;
          if (ch.kind === 'quaternion') {
            q.fromArray(v as unknown as number[]);
            if (a.wq === 0) a.q.copy(q); else a.q.slerp(q, wb / (a.wq + wb));
            a.wq += wb;
          } else {
            a.p.addScaledVector(p.fromArray(v as unknown as number[]), wb);
            a.wp += wb;
          }
        }
      }
      // what the weights leave over is the rest pose
      for (const [b, a] of acc) {
        const r = rest.get(b)!;
        if (a.wq <= 0) b.quaternion.copy(r.q); else b.quaternion.copy(r.q).slerp(a.q, Math.min(1, a.wq));
        b.position.copy(a.p).addScaledVector(r.p, Math.max(0, 1 - a.wp));
      }
    },
  };
}

export type ClipPlayer = ReturnType<typeof createClipPlayer>;
