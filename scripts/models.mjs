// Builds the prop models with Blender:  npm run models [-- name ...]
// and the cat (mesh, paint, skeleton, clips): npm run cat [-- views | who | rig]
//
// Blender is looked for in BLENDER (an environment variable with the full path to the
// program), then on PATH, then in the usual install folders (Steam, Program Files).
// The models themselves are described in models/ — see models/build.py and models/cat/build.py.

import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { slimAnimations } from './glb-anim.mjs';
import { packUVs, packWeights } from './glb-weights.mjs';

function findBlender() {
  const candidates = [process.env.BLENDER];
  try { candidates.push(execFileSync(process.platform === 'win32' ? 'where' : 'which', ['blender'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).split(/\r?\n/)[0]); } catch { /* not on PATH */ }
  const pf = [process.env['ProgramFiles'], process.env['ProgramFiles(x86)']].filter(Boolean);
  for (const base of pf) {
    candidates.push(path.join(base, 'Steam', 'steamapps', 'common', 'Blender', 'blender.exe'));
    const foundation = path.join(base, 'Blender Foundation');
    if (fs.existsSync(foundation)) for (const dir of fs.readdirSync(foundation).sort().reverse()) candidates.push(path.join(foundation, dir, 'blender.exe'));
  }
  candidates.push('/Applications/Blender.app/Contents/MacOS/Blender', '/usr/bin/blender');
  return candidates.find((c) => c && fs.existsSync(c));
}

/** What is inside a .glb, read from its JSON chunk. */
function describe(file) {
  const buf = fs.readFileSync(file);
  const json = JSON.parse(buf.subarray(20, 20 + buf.readUInt32LE(12)).toString('utf8'));
  const attrs = new Set(json.meshes.flatMap((m) => m.primitives.flatMap((p) => Object.keys(p.attributes))));
  return `${(buf.length / 1024).toFixed(0)} KB, nodes [${json.nodes.map((n) => n.name).join(', ')}], materials [${(json.materials ?? []).map((m) => m.name).join(', ')}], attributes [${[...attrs].join(', ')}]`;
}

const blender = findBlender();
if (!blender) {
  console.error('Blender was not found. Install it, or set BLENDER to the full path of the program.');
  process.exit(1);
}
const cat = process.argv[2] === '--cat';
const names = process.argv.slice(cat ? 3 : 2);
const run = spawnSync(blender, ['-b', '--factory-startup', '-P', cat ? 'models/cat/build.py' : 'models/build.py', '--', ...names], { encoding: 'utf8' });
const lines = `${run.stdout}\n${run.stderr}`.split(/\r?\n/);
// Blender exits with 0 even when the script threw, so a traceback is the sign of failure
const failed = run.status !== 0 || lines.some((l) => l.startsWith('Traceback'));
for (const l of lines) if (/^MODEL |^CAT |Traceback|Error|^\s+File "/.test(l)) console.log(l);
if (failed) { console.error('Building the models failed.'); process.exit(1); }
if (cat) {
  // the atlas goes to the game as a .webp: a quarter of the size of the PNG
  const { default: sharp } = await import('sharp');
  await sharp('.shots/cat/atlas.png').webp({ quality: 90 }).toFile('public/models/cat-atlas.webp');
  // clips without the channels that only hold rest values, then the skin weights as bytes rather than floats
  const [b0, b1] = slimAnimations('public/models/cat.glb');
  console.log(`cat.glb clips slimmed: ${(b0 / 1024).toFixed(0)} → ${(b1 / 1024).toFixed(0)} KB`);
  const [before, after] = packWeights('public/models/cat.glb');
  console.log(`cat.glb skin weights packed: ${(before / 1024).toFixed(0)} → ${(after / 1024).toFixed(0)} KB`);
  const [uv0, uv1] = packUVs('public/models/cat.glb');
  console.log(`cat.glb texture coordinates packed: ${(uv0 / 1024).toFixed(0)} → ${(uv1 / 1024).toFixed(0)} KB`);
  for (const f of ['cat.glb', 'cat-atlas.webp', 'cat.json']) console.log(`${f}: ${(fs.statSync(`public/models/${f}`).size / 1024).toFixed(0)} KB`);
  console.log('Pictures to check: .shots/cat/ (painted-*.png)');
  process.exit(0);
}

const out = 'public/models/props';
for (const f of fs.readdirSync(out).filter((f) => f.endsWith('.glb') && (!names.length || names.includes(f.slice(0, -4))))) console.log(`${f}: ${describe(path.join(out, f))}`);
console.log('Pictures to check: .shots/models/');
