# Builds the cat's mesh: takes the shape the generator made and repairs it, defect by
# defect (models/cat/repair.py), so the game no longer has to do it at every launch;
# then paints it: the reference pictures baked into one texture (models/cat/paint.py).
#
#   blender -b --factory-startup -P models/cat/build.py [-- views]
#
# Writes clay pictures of the result to .shots/cat/fixed-*.png, next to the raw-*.png of
# inspect.py, and the painted cat to painted-*.png (the atlas itself: atlas.png).
# Add "views" after -- to also photograph the mesh after each step, "who" to see which
# picture paints which part of the cat (who-*.png).
# Spec: docs/specs/09-models.md; the defect list is in issue #74.

import json
import os
import sys

import bmesh
import bpy

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

import common  # noqa: E402
import paint  # noqa: E402
import repair  # noqa: E402

args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
each_step = 'views' in args

scene, cam, sun = common.setup()
cat = common.load_cat()
cat.name = 'cat'


def edit(step, fn, look=True):
    """Run one repair on the cat's mesh and report what it touched."""
    bm = bmesh.new()
    bm.from_mesh(cat.data)
    bm.verts.ensure_lookup_table()
    result = fn(bm, repair.measure(bm))
    bm.normal_update()
    bm.to_mesh(cat.data)
    bm.free()
    cat.data.update()
    print(f'CAT {step}: {result}')
    if each_step and look:
        common.shoot(scene, cam, sun, cat, f'step-{step}', views=['front', 'quarter', 'side', 'face', 'chin', 'rear'])


edit('centre', lambda bm, m: f'midline moved by {repair.centre(bm):+.3f}')
edit('whiskers', lambda bm, m: '%d wire points removed, %d holes closed' % repair.remove_whiskers(bm, m))
common.only(cat)
repair.mirror(cat)
print(f'CAT mirror: {len(cat.data.polygons)} faces after mirroring the left half')
edit('seam', lambda bm, m: f'{repair.smooth_seam(bm, m)} points along the join smoothed')
edit('forehead', lambda bm, m: f'{repair.smooth_forehead(bm, m)} points ironed')
edit('eyes', lambda bm, m: f'{repair.smooth_eye_rims(bm, m)} points evened')
edit('chin', lambda bm, m: f'{repair.sculpt_chin(bm, m)} points of the slope under the mouth')
edit('neck', lambda bm, m: f'{repair.soften_neck(bm, m)} points softened')
kept = {}
# the pictures are laid over the cat by where its paws and rump are, measured as the game measures the raw mesh
edit('landmarks', lambda bm, m: kept.update(marks=paint.landmarks(bm, m)) or kept['marks'], look=False)
edit('stub', lambda bm, m: f'{repair.remove_stub(bm, m)} points relaxed into the rump')
edit('rump', lambda bm, m: f'{repair.smooth_rump(bm, m)} points of the back end smoothed')
edit('tail measure', lambda bm, m: kept.update(tail=m) or 'measured', look=False)
common.only(cat)
repair.join_tail(cat, kept['tail'])
edit('tail', lambda bm, m: kept.update(join=repair.shape_tail_root(bm, kept['tail'])) or f'tail grown out of the rump, join at {kept["join"]:.2f} of its length')
cat['tail_join'] = kept['join']

tris = sum(len(p.vertices) - 2 for p in cat.data.polygons)
size = [max(v.co[i] for v in cat.data.vertices) - min(v.co[i] for v in cat.data.vertices) for i in range(3)]
check = bmesh.new()
check.from_mesh(cat.data)
on_tail = check.verts.layers.float['tail']
# the tail's root is an open ring sunk into the body; anywhere else an open edge is a hole in the skin
open_body = [e for e in check.edges if e.is_boundary and all(v[on_tail] == 0 for v in e.verts)]
holes = len(open_body)
if holes:
    print('CAT open edges at', sorted({tuple(round(c, 2) for c in e.verts[0].co) for e in open_body})[:12])
check.free()
print(f'CAT result: {tris} triangles, {holes} open edges, size x {size[0]:.2f} y {size[1]:.2f} z {size[2]:.2f}')
common.shoot(scene, cam, sun, cat, 'fixed')

atlas, report, who = paint.paint(cat, kept['tail'], kept['marks'])
atlas_png = os.path.join(common.SHOTS, 'atlas.png')
paint.save_png(atlas, atlas_png)
print(f'CAT paint: {report}')
common.shoot(scene, cam, sun, cat, 'painted', material=paint.textured(atlas_png))
if 'who' in args:
    # which picture paints where (front red, sides green, back blue, top yellow, filled in grey, tail violet)
    who_png = os.path.join(common.SHOTS, 'atlas-who.png')
    paint.save_png(who, who_png)
    common.shoot(scene, cam, sun, cat, 'who', material=paint.textured(who_png))

# for the game: the mesh, the atlas (made a .webp by scripts/models.mjs) and what it needs to know
GAME = os.path.join(common.ROOT, 'public', 'models')
paint.export(cat, os.path.join(GAME, 'cat.glb'))
with open(os.path.join(GAME, 'cat.json'), 'w') as f:
    json.dump(paint.game_info(kept['marks'], kept['tail'], kept['join']), f, indent=2)
    f.write('\n')
print('CAT game files: public/models/cat.glb, cat.json; atlas', atlas_png)
print('CAT pictures in', common.SHOTS)
