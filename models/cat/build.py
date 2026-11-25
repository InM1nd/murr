# Builds the cat's mesh: takes the shape the generator made and repairs it, defect by
# defect (models/cat/repair.py), so the game no longer has to do it at every launch.
#
#   blender -b --factory-startup -P models/cat/build.py [-- views]
#
# Writes clay pictures of the result to .shots/cat/fixed-*.png, next to the raw-*.png of
# inspect.py. Add "views" after -- to also photograph the mesh after each step.
# Spec: docs/specs/09-models.md; the defect list is in issue #74.

import os
import sys

import bmesh
import bpy

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

import common  # noqa: E402
import repair  # noqa: E402

each_step = 'views' in sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else False

scene, cam, sun = common.setup()
cat = common.load_cat()
cat.name = 'cat'


def edit(step, fn):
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
    if each_step:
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
edit('stub', lambda bm, m: f'{repair.remove_stub(bm, m)} points relaxed into the rump')
edit('tail', lambda bm, m: f'{repair.add_tail(bm, m)} points of new tail')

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
print('CAT pictures in', common.SHOTS)
