// Shrinks the skin weights of a .glb: Blender writes them as 32-bit floats, glTF allows bytes
// (0..255 meaning 0..1), and four weights that add up to one need no more. For the cat that
// is a quarter of the size of its largest part (spec 01: the phone downloads all of it).
// The bytes of each point are made to add up to exactly 255, so the skin never swells.

import fs from 'node:fs';

/** Float weights, four per point → bytes, four per point, each four adding up to 255. */
export function quantizeWeights(w) {
  const out = new Uint8Array(w.length);
  for (let i = 0; i < w.length; i += 4) {
    const sum = w[i] + w[i + 1] + w[i + 2] + w[i + 3] || 1;
    let total = 0, big = i;
    for (let k = i; k < i + 4; k++) {
      out[k] = Math.round((w[k] / sum) * 255);
      total += out[k];
      if (w[k] > w[big]) big = k;
    }
    out[big] += 255 - total;           // rounding left over goes to the strongest bone
  }
  return out;
}

/** Rewrite the .glb in place with byte weights. Returns [size before, size after]. */
export function packWeights(file) {
  const glb = fs.readFileSync(file);
  const jsonLen = glb.readUInt32LE(12);
  const json = JSON.parse(glb.subarray(20, 20 + jsonLen).toString('utf8'));
  const binStart = 20 + jsonLen + 8;
  const bin = glb.subarray(binStart, binStart + glb.readUInt32LE(20 + jsonLen));

  const replaced = new Map();           // bufferView index → new bytes
  for (const mesh of json.meshes) for (const prim of mesh.primitives) {
    const idx = prim.attributes.WEIGHTS_0;
    if (idx === undefined) continue;
    const acc = json.accessors[idx];
    if (acc.componentType !== 5126 || replaced.has(acc.bufferView)) continue;
    const view = json.bufferViews[acc.bufferView];
    if (view.byteStride) throw new Error('interleaved weights are not handled');
    const floats = new Float32Array(bin.buffer.slice(bin.byteOffset + view.byteOffset + (acc.byteOffset ?? 0), bin.byteOffset + view.byteOffset + (acc.byteOffset ?? 0) + acc.count * 16));
    replaced.set(acc.bufferView, Buffer.from(quantizeWeights(floats).buffer));
    acc.componentType = 5121;
    acc.normalized = true;
    acc.byteOffset = 0;
  }
  if (!replaced.size) return [glb.length, glb.length];

  // lay the buffer views out again, each on a 4-byte boundary
  const parts = [];
  let at = 0;
  json.bufferViews.forEach((view, i) => {
    const bytes = replaced.get(i) ?? bin.subarray(view.byteOffset, view.byteOffset + view.byteLength);
    const pad = (4 - (at % 4)) % 4;
    if (pad) { parts.push(Buffer.alloc(pad)); at += pad; }
    view.byteOffset = at;
    view.byteLength = bytes.length;
    parts.push(bytes);
    at += bytes.length;
  });
  const newBin = Buffer.concat([...parts, Buffer.alloc((4 - (at % 4)) % 4)]);
  json.buffers[0].byteLength = newBin.length;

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
