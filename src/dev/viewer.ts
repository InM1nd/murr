// Dev-only: contact sheet of the 3D cat.
//   /viewer.html            six directions, standing
//   /viewer.html?pose=sit   six directions, one pose
//   /viewer.html?poses      every pose from the game camera (clips of cat.glb, or the fallback's tables)
//   &debug                  plain clay (shape only)   &shells=10   &t=1.3 (animation time)
import * as THREE from 'three';
import { FALLBACK } from '../cat/poses';
import { Cat3D, POSES, type PoseName } from '../cat3d';

const q = new URLSearchParams(location.search);
const W = 1200, H = 800;
// every pose on one sheet needs a finer grid than the six directions
const COLS = q.has('poses') ? 4 : 3, ROWS = q.has('poses') ? 3 : 2;
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setSize(W, H);
renderer.setScissorTest(true);
document.body.appendChild(renderer.domElement);
const scene = new THREE.Scene();
scene.background = new THREE.Color('#c9c8c9');
const grid = new THREE.GridHelper(4, 8, '#999', '#bbb');
scene.add(grid);

const cat = await Cat3D.load('/models/', { debug: q.has('debug'), shells: Number(q.get('shells') ?? 0) });
scene.add(cat.group);
Object.assign(window, { cat, THREE, POSES });
const labels = document.getElementById('labels')!;
const cw = W / COLS, ch = H / ROWS;

function settle(pose: PoseName, time: number) {
  cat.setPose(pose, 0.01);
  for (let i = 0; i < 40; i++) cat.update(0.05);       // 2 s: long enough for a transition clip to land
  cat.update(time);
}
function cell(i: number, name: string, cam: THREE.Camera) {
  const col = i % COLS, row = Math.floor(i / COLS);
  renderer.setViewport(col * cw, H - (row + 1) * ch, cw, ch);
  renderer.setScissor(col * cw, H - (row + 1) * ch, cw, ch);
  renderer.render(scene, cam);
  const d = document.createElement('div'); d.textContent = name; d.style.left = `${col * cw + 6}px`; d.style.top = `${row * ch + 6}px`; labels.appendChild(d);
}
const ortho = (pos: THREE.Vector3, up = new THREE.Vector3(0, 1, 0), s = 1.25) => {
  const c = new THREE.OrthographicCamera(-s * cw / ch, s * cw / ch, s, -s, 0.1, 50);
  c.position.copy(pos); c.up.copy(up); c.lookAt(0, pos.y, 0);
  return c;
};
const gameCam = () => {
  const c = new THREE.PerspectiveCamera(24, cw / ch, 0.1, 50);
  c.position.set(1.6, 2.1, 6.6); c.lookAt(0, 0.85, 0);
  return c;
};

function sheet(pose: PoseName | 'all', time = 0, eyes: 'open' | 'closed' | 'happy' | 'angry' | 'half' = 'open') {
  labels.innerHTML = '';
  renderer.setScissorTest(false); renderer.clear(); renderer.setScissorTest(true);
  cat.eyes.closed = eyes === 'closed' ? 1 : 0; cat.eyes.happy = eyes === 'happy' ? 1 : 0; cat.eyes.angry = eyes === 'angry' ? 1 : 0; cat.eyes.half = eyes === 'half' ? 1 : 0;
  if (pose === 'all') {
    (Object.keys(FALLBACK) as PoseName[]).forEach((p, i) => { settle(p, time); cell(i, p, gameCam()); });
    return;
  }
  // force a re-blend even if the pose name is unchanged (pose tables may have been edited live)
  cat.setPose(pose === 'stand' ? 'sit' : 'stand', 0.01);
  settle(pose, time);
  const y = 1;
  cell(0, 'front (+Z)', ortho(new THREE.Vector3(0, y, 5)));
  cell(1, 'left side (+X)', ortho(new THREE.Vector3(5, y, 0)));
  cell(2, 'right side (-X)', ortho(new THREE.Vector3(-5, y, 0)));
  cell(3, 'back (-Z)', ortho(new THREE.Vector3(0, y, -5)));
  cell(4, 'game camera', gameCam());
  const top = new THREE.OrthographicCamera(-1.25 * cw / ch, 1.25 * cw / ch, 1.25, -1.25, 0.1, 50);
  top.position.set(0, 6, 0); top.up.set(0, 0, -1); top.lookAt(0, 0, 0);
  cell(5, 'top', top);
}
/** One large picture from a chosen angle: big('sit', yawDegrees, pitchDegrees, zoom). */
function big(pose: PoseName = 'sit', yaw = 12, pitch = 10, zoom = 1, eyes: 'open' | 'closed' | 'happy' | 'angry' | 'half' = 'open') {
  labels.innerHTML = '';
  cat.eyes.closed = eyes === 'closed' ? 1 : 0; cat.eyes.happy = eyes === 'happy' ? 1 : 0; cat.eyes.angry = eyes === 'angry' ? 1 : 0; cat.eyes.half = eyes === 'half' ? 1 : 0;
  cat.setPose(pose === 'stand' ? 'sit' : 'stand', 0.01);
  settle(pose, 0);
  frame(yaw, pitch, zoom);
}
/** Draw the cat as it is right now (no pose reset): step it with cat.update(dt) between calls to see motion. */
function frame(yaw = 12, pitch = 10, zoom = 1) {
  renderer.setViewport(0, 0, W, H); renderer.setScissor(0, 0, W, H);
  const c = new THREE.PerspectiveCamera(24, W / H, 0.1, 50);
  const d = 7.2 / zoom, y = (yaw * Math.PI) / 180, p = (pitch * Math.PI) / 180;
  c.position.set(Math.sin(y) * Math.cos(p) * d, 0.9 + Math.sin(p) * d, Math.cos(y) * Math.cos(p) * d);
  c.lookAt(0, 0.9, 0);
  renderer.render(scene, c);
}
/** Save the current canvas at full resolution to .shots/<name> (dev server only). */
async function shot(name: string) {
  const blob = await new Promise<Blob | null>((r) => renderer.domElement.toBlob(r, 'image/png'));
  await fetch('/__shot?name=' + encodeURIComponent(name), { method: 'POST', body: blob });
  return name;
}
Object.assign(window, { sheet, big, frame, shot, POSES });
if (q.has('big')) { grid.visible = false; scene.background = new THREE.Color(q.get('bg') ?? '#c98a62'); }
if (q.has('big')) big((q.get('pose') as PoseName) ?? 'sit', Number(q.get('yaw') ?? 12), Number(q.get('pitch') ?? 10), Number(q.get('zoom') ?? 1));
else sheet(q.has('poses') ? 'all' : ((q.get('pose') as PoseName) ?? 'stand'), Number(q.get('t') ?? 0));
document.title = 'rendered ' + JSON.stringify(cat.info);
