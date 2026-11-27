// Fewer draws for things that never move their parts: the stand-ins of props3d.ts are built from
// many small shapes, each with a material of its own colour, and each shape costs a draw of its
// own — twice with real shadows. Parts that differ only in colour and in how densely the felt
// lies on them (the same felt texture, roughness, sides) are baked into one mesh: the colour goes
// into the vertex colours, the felt's repeat into the UVs (spec 01: no more than 60 draws a frame).
// Only for things whose parts the game does not touch afterwards (not the bowl, the litter tray
// or the lamp, whose food, sand and glow change). The room's window frame and skirting use it too.

import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

type Std = THREE.MeshStandardMaterial;
interface Batch { material: Std; parts: THREE.BufferGeometry[]; cast: boolean; receive: boolean }

/** What a merged part keeps of its material: everything but the colour and the felt's repeat. */
function batchKey(m: Std, g: THREE.BufferGeometry): string {
  return [m.map?.source.uuid ?? '-', m.bumpMap?.source.uuid ?? '-', m.bumpScale, m.roughness, m.metalness, m.side, m.transparent, m.opacity,
    m.emissive.getHexString(), Object.keys(g.attributes).sort().join(',')].join('|');
}

/** `root` with its meshes merged by material (see the top of the file). Returns `root`. */
export function mergeStatic(root: THREE.Object3D): THREE.Object3D {
  root.updateMatrixWorld(true);
  const toRoot = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const batches = new Map<string, Batch>();
  const taken: THREE.Mesh[] = [];
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    const m = mesh.material as Std;
    if (o === root || !mesh.isMesh || Array.isArray(mesh.material) || !m.isMeshStandardMaterial || m.vertexColors) return;
    const g = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone();
    g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(toRoot, mesh.matrixWorld));
    const key = batchKey(m, g);
    // the part's colour per vertex, and the felt laid as densely as its own material had it
    const n = g.getAttribute('position').count, c = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { c[i * 3] = m.color.r; c[i * 3 + 1] = m.color.g; c[i * 3 + 2] = m.color.b; }
    g.setAttribute('color', new THREE.BufferAttribute(c, 3));
    const uv = g.getAttribute('uv') as THREE.BufferAttribute | undefined;
    if (uv && m.map) for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * m.map.repeat.x + m.map.offset.x, uv.getY(i) * m.map.repeat.y + m.map.offset.y);
    let b = batches.get(key);
    if (!b) batches.set(key, (b = { material: m, parts: [], cast: false, receive: false }));
    b.parts.push(g);
    b.cast ||= mesh.castShadow; b.receive ||= mesh.receiveShadow;
    taken.push(mesh);
  });
  if (taken.length < 2) return root;
  for (const mesh of taken) mesh.removeFromParent();
  for (const { material, parts, cast, receive } of batches.values()) {
    const geo = parts.length > 1 ? mergeGeometries(parts) : parts[0];
    if (!geo) continue;
    const mat = material.clone();
    mat.color.set(0xffffff);
    mat.vertexColors = true;
    for (const t of [mat.map, mat.bumpMap]) if (t) { t.repeat.set(1, 1); t.offset.set(0, 0); }
    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = cast; mesh.receiveShadow = receive;
    root.add(mesh);
  }
  return root;
}
