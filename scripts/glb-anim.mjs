// Slims the clips of a .glb: Blender writes every bone a scale and a translation channel in
// every clip, but the cat's bones never scale and only the root ever moves (models/cat/clips.py
// keys the others at rest), so those channels hold nothing but the rest values. Dropping them
// changes no motion — a missing channel means "at rest" to the game's clip player — and leaves
// the accessors and buffer views they used, which are pruned with the bytes behind them.
// The same goes for a rotation that stays at rest all through a clip (the jaw, which only the game
// moves). A channel that holds one value all through a clip (the ears in a walk) is cut down to
// a single key: the player holds it the same. The cat must stay small enough for the offline
// cache (the PWA precaches files up to 2 MB).

import fs from 'node:fs';

/** Which animation channels to keep: rotations, and the root's translation. Pure: works on the glTF JSON. */
export function keepChannel(json, channel) {
  const path = channel.target.path, name = json.nodes[channel.target.node]?.name;
  return path === 'rotation' || (path === 'translation' && name === 'root');
}

/** The value `n` numbers long that every key of `values` holds, or null if they differ. */
export function constantValue(values, n, eps = 1e-5) {
  for (let i = n; i < values.length; i++) if (Math.abs(values[i] - values[i % n]) > eps) return null;
  return Array.from(values.slice(0, n));
}

/** A rotation (x, y, z, w) that is no turn at all. */
export const isRest = (q, eps = 1e-5) => Math.abs(q[0]) < eps && Math.abs(q[1]) < eps && Math.abs(q[2]) < eps && Math.abs(Math.abs(q[3]) - 1) < eps;

/** Rewrite the .glb in place without the empty channels. Returns [size before, size after]. */
export function slimAnimations(file) {
  const glb = fs.readFileSync(file);
  const jsonLen = glb.readUInt32LE(12);
  const json = JSON.parse(glb.subarray(20, 20 + jsonLen).toString('utf8'));
  const binStart = 20 + jsonLen + 8;
  const bin = glb.subarray(binStart, binStart + glb.readUInt32LE(20 + jsonLen));
  if (!json.animations?.length) return [glb.length, glb.length];

  // the numbers behind an accessor of floats (not interleaved)
  const floats = (a) => {
    const acc = json.accessors[a], view = json.bufferViews[acc.bufferView];
    const n = { SCALAR: 1, VEC3: 3, VEC4: 4 }[acc.type];
    if (acc.componentType !== 5126 || view.byteStride || !n) return null;
    const start = bin.byteOffset + (view.byteOffset ?? 0) + (acc.byteOffset ?? 0);
    return { n, values: new Float32Array(bin.buffer.slice(start, start + acc.count * n * 4)) };
  };
  // new one-key accessors, their bytes kept aside until the buffer is laid out again
  const extra = new Map();          // buffer view index → bytes
  const oneKey = (numbers, type) => {
    const bytes = Buffer.from(new Float32Array(numbers).buffer);
    json.bufferViews.push({ buffer: 0, byteLength: bytes.length });
    extra.set(json.bufferViews.length - 1, bytes);
    json.accessors.push({ bufferView: json.bufferViews.length - 1, componentType: 5126, count: 1, type,
      ...(type === 'SCALAR' ? { min: numbers, max: numbers } : {}) });
    return json.accessors.length - 1;
  };
  let zero = -1;                    // one shared time key at 0
  for (const anim of json.animations) {
    const channels = anim.channels.filter((c) => {
      if (!keepChannel(json, c)) return false;
      const s = anim.samplers[c.sampler], out = floats(s.output);
      const v = out && constantValue(out.values, out.n);
      if (!v) return true;
      if (c.target.path === 'rotation' && isRest(v)) return false;           // at rest all through: the player's default
      if (zero < 0) zero = oneKey([0], 'SCALAR');
      anim.samplers[c.sampler] = { ...s, input: zero, output: oneKey(v, out.n === 4 ? 'VEC4' : 'VEC3'), interpolation: 'LINEAR' };
      return true;
    });
    const used = [...new Set(channels.map((c) => c.sampler))];
    const remap = new Map(used.map((s, i) => [s, i]));
    anim.samplers = used.map((s) => anim.samplers[s]);
    anim.channels = channels.map((c) => ({ ...c, sampler: remap.get(c.sampler) }));
  }

  // accessors still in use, and the buffer views behind them
  const usedAcc = new Set();
  for (const m of json.meshes ?? []) for (const p of m.primitives) {
    Object.values(p.attributes).forEach((a) => usedAcc.add(a));
    if (p.indices !== undefined) usedAcc.add(p.indices);
  }
  for (const s of json.skins ?? []) if (s.inverseBindMatrices !== undefined) usedAcc.add(s.inverseBindMatrices);
  for (const a of json.animations) for (const s of a.samplers) { usedAcc.add(s.input); usedAcc.add(s.output); }
  const accOrder = [...usedAcc].sort((x, y) => x - y), accMap = new Map(accOrder.map((a, i) => [a, i]));
  const accessors = accOrder.map((a) => json.accessors[a]);
  const viewOrder = [...new Set(accessors.map((a) => a.bufferView))].sort((x, y) => x - y), viewMap = new Map(viewOrder.map((v, i) => [v, i]));

  // lay the kept views out again, each on a 4-byte boundary
  const parts = [];
  let at = 0;
  const views = viewOrder.map((v) => {
    const view = json.bufferViews[v];
    const bytes = extra.get(v) ?? bin.subarray(view.byteOffset ?? 0, (view.byteOffset ?? 0) + view.byteLength);
    const pad = (4 - (at % 4)) % 4;
    if (pad) { parts.push(Buffer.alloc(pad)); at += pad; }
    const out = { ...view, byteOffset: at };
    parts.push(bytes);
    at += bytes.length;
    return out;
  });
  const newBin = Buffer.concat([...parts, Buffer.alloc((4 - (at % 4)) % 4)]);
  json.bufferViews = views;
  json.accessors = accessors.map((a) => ({ ...a, bufferView: viewMap.get(a.bufferView) }));
  json.buffers[0].byteLength = newBin.length;
  const re = (i) => accMap.get(i);
  for (const m of json.meshes ?? []) for (const p of m.primitives) {
    for (const k of Object.keys(p.attributes)) p.attributes[k] = re(p.attributes[k]);
    if (p.indices !== undefined) p.indices = re(p.indices);
  }
  for (const s of json.skins ?? []) if (s.inverseBindMatrices !== undefined) s.inverseBindMatrices = re(s.inverseBindMatrices);
  for (const a of json.animations) for (const s of a.samplers) { s.input = re(s.input); s.output = re(s.output); }

  let text = Buffer.from(JSON.stringify(json), 'utf8');
  text = Buffer.concat([text, Buffer.alloc((4 - (text.length % 4)) % 4, 0x20)]);
  const header = Buffer.alloc(12);
  header.writeUInt32LE(0x46546c67, 0); header.writeUInt32LE(2, 4);
  header.writeUInt32LE(12 + 8 + text.length + 8 + newBin.length, 8);
  const chunk = (type, data) => { const h = Buffer.alloc(8); h.writeUInt32LE(data.length, 0); h.writeUInt32LE(type, 4); return Buffer.concat([h, data]); };
  const out = Buffer.concat([header, chunk(0x4e4f534a, text), chunk(0x004e4942, newBin)]);
  fs.writeFileSync(file, out);
  return [glb.length, out.length];
}
