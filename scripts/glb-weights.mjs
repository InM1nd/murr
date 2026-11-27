// Shrinks the mesh data of a .glb (spec 01: the phone downloads all of it, and the offline cache
// takes files up to 2 MB). Blender writes everything as 32-bit floats; core glTF allows smaller:
//   - skin weights as bytes (0..255 meaning 0..1): four weights that add up to one need no more.
//     The bytes of each point are made to add up to exactly 255, so the skin never swells;
//   - texture coordinates as 16-bit numbers (0..65535 meaning 0..1): on the 2048 atlas a step is
//     three hundredths of a texel.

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

/** Texture coordinates (0..1) → 16-bit numbers. */
export function quantizeUVs(uv) {
  const out = new Uint16Array(uv.length);
  for (let i = 0; i < uv.length; i++) out[i] = Math.round(Math.min(1, Math.max(0, uv[i])) * 65535);
  return out;
}

/**
 * Rewrite the .glb in place with the float accessors of `attribute` replaced by smaller numbers:
 * `size` floats per element, `quantize` turns them into a typed array of `componentType`.
 * Returns [size before, size after].
 */
function shrink(file, attribute, size, componentType, quantize) {
  const glb = fs.readFileSync(file);
  const jsonLen = glb.readUInt32LE(12);
  const json = JSON.parse(glb.subarray(20, 20 + jsonLen).toString('utf8'));
  const binStart = 20 + jsonLen + 8;
  const bin = glb.subarray(binStart, binStart + glb.readUInt32LE(20 + jsonLen));

  const replaced = new Map();           // bufferView index → new bytes
  for (const mesh of json.meshes) for (const prim of mesh.primitives) {
    const idx = prim.attributes[attribute];
    if (idx === undefined) continue;
    const acc = json.accessors[idx];
    if (acc.componentType !== 5126 || replaced.has(acc.bufferView)) continue;
    const view = json.bufferViews[acc.bufferView];
    if (view.byteStride) throw new Error(`interleaved ${attribute} is not handled`);
    const start = bin.byteOffset + view.byteOffset + (acc.byteOffset ?? 0);
    const floats = new Float32Array(bin.buffer.slice(start, start + acc.count * size * 4));
    replaced.set(acc.bufferView, Buffer.from(quantize(floats).buffer));
    acc.componentType = componentType;
    acc.normalized = true;
    acc.byteOffset = 0;
    delete acc.min; delete acc.max;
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

/** Skin weights as bytes. Returns [size before, size after]. */
export const packWeights = (file) => shrink(file, 'WEIGHTS_0', 4, 5121, quantizeWeights);
/** Texture coordinates as 16-bit numbers. Returns [size before, size after]. */
export const packUVs = (file) => shrink(file, 'TEXCOORD_0', 2, 5123, quantizeUVs);
