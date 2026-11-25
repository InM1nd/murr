// Prop models built in Blender (models/, `npm run models`) and how the game gets them.
// A model is asked for by name; until its file has arrived the caller keeps using the
// stand-in made of simple shapes, and is told when to swap. A missing file is not an
// error: the stand-in simply stays.

import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { soft } from '../props3d';

type Entry = { model: THREE.Group | null; waiting: Array<() => void> };
const cache = new Map<string, Entry>();
/** One felt material per colour, shared by every prop. */
const felts = new Map<number, THREE.Material>();

/** Models name a material "felt:…" to get the game's felt in that colour. */
function dress(root: THREE.Object3D) {
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.castShadow = mesh.receiveShadow = true;
    const from = mesh.material as THREE.MeshStandardMaterial;
    if (!from.name.startsWith('felt:')) return;
    const colour = from.color.getHex();
    if (!felts.has(colour)) {
      const felt = soft(colour, 1);
      felt.vertexColors = true;       // the crease shadow baked into the model
      felts.set(colour, felt);
    }
    mesh.material = felts.get(colour)!;
  });
}

/**
 * A fresh copy of the model `name`, or null if it is not here (yet). The first call starts
 * the download; `onReady` runs once when it has arrived, so the caller can ask again.
 */
export function propModel(name: string, onReady: () => void): THREE.Group | null {
  let entry = cache.get(name);
  if (!entry) {
    entry = { model: null, waiting: [] };
    cache.set(name, entry);
    const mine = entry;
    new GLTFLoader().load(`/models/props/${name}.glb`, (gltf) => {
      dress(gltf.scene);
      mine.model = gltf.scene;
      for (const cb of mine.waiting.splice(0)) cb();
    }, undefined, () => { mine.waiting.length = 0; });
  }
  if (entry.model) return entry.model.clone(true);
  entry.waiting.push(onReady);
  return null;
}
