# Builds the cat: takes the shape the generator made and repairs it, defect by defect
# (models/cat/repair.py), so the game no longer has to do it at every launch; paints it, the
# reference pictures baked into one texture (models/cat/paint.py); gives it a skeleton with
# skin weights (models/cat/rig.py) and its animation clips (models/cat/clips.py).
#
#   blender -b --factory-startup -P models/cat/build.py [-- views | who | rig]
#
# Writes clay pictures of the result to .shots/cat/fixed-*.png, next to the raw-*.png of
# inspect.py, the painted cat to painted-*.png (the atlas itself: atlas.png) and the cat in
# each clip to clip-<name>-*.png.
# After -- : "views" also photographs the mesh after each repair, "who" shows which picture
# paints which part of the cat (who-*.png), "rig" skips repairing and painting and starts
# from the painted cat the last full build left in .shots/cat/painted.blend (fast, for
# working on the skeleton and the clips).
# Spec: docs/specs/09-models.md; the defect list is in issue #74, the skeleton is #66.

import json
import os
import sys

import bmesh
import bpy

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

import clips  # noqa: E402
import common  # noqa: E402
import face  # noqa: E402
import paint  # noqa: E402
import repair  # noqa: E402
import rig  # noqa: E402

args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
each_step = 'views' in args
CACHE = os.path.join(common.SHOTS, 'painted.blend')
ATLAS = os.path.join(common.SHOTS, 'atlas.png')


def repair_and_paint():
    """The generated mesh repaired and painted. Returns the scene, camera, light, the cat and its landmarks."""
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
    paint.save_png(atlas, ATLAS)
    print(f'CAT paint: {report}')
    common.shoot(scene, cam, sun, cat, 'painted', material=paint.textured(ATLAS))
    if 'who' in args:
        # which picture paints where (front red, sides green, back blue, top yellow, filled in grey, tail violet)
        who_png = os.path.join(common.SHOTS, 'atlas-who.png')
        paint.save_png(who, who_png)
        common.shoot(scene, cam, sun, cat, 'who', material=paint.textured(who_png))

    # what the skeleton step needs, kept with the cat so "rig" can start from here
    cat['kept'] = json.dumps(kept)
    bpy.ops.wm.save_as_mainfile(filepath=CACHE)
    return scene, cam, sun, cat, kept


def from_cache():
    """The painted cat as the last full build left it."""
    if not os.path.exists(CACHE):
        raise SystemExit('CAT no painted cat in .shots/cat/painted.blend yet: run the full build (npm run cat) once')
    bpy.ops.wm.open_mainfile(filepath=CACHE)
    scene = bpy.context.scene
    cat = bpy.data.objects['cat']
    print('CAT starting from the painted cat in', CACHE)
    return scene, bpy.data.objects['cam'], bpy.data.objects['sun'], cat, json.loads(cat['kept'])


scene, cam, sun, cat, kept = from_cache() if 'rig' in args else repair_and_paint()

pics = paint.Pictures(kept['marks'])
mouth, how = face.mouth_of(pics)
mouth3 = face.mouth_3d(pics, mouth, cat)
print(f'CAT mouth {how}: {mouth}, on the cat at height {mouth3["y"]:.3f}, front {mouth3["z"]:.3f}')
arm, report = rig.build(cat, kept['marks'], kept['tail'], mouth3, face.jaw_weights(cat, mouth3))
print(f'CAT rig: {report}')
light, report = rig.light_copy(cat, arm)
light.hide_render = True                  # not in the pictures: they show the full cat
print(f'CAT {report}')
print(f'CAT clips: {clips.add_all(arm)}')
painted = paint.textured(ATLAS)
for name in clips.CLIPS:
    for k, frame in enumerate(clips.frames_to_show(name)):
        clips.show(arm, name, frame)
        common.shoot(scene, cam, sun, cat, f'clip-{name}{k + 1 if k else ""}', views=['front', 'quarter', 'side'], material=painted)
clips.reset(arm)

# for the game: the mesh with its skeleton and clips, the atlas (made a .webp by scripts/models.mjs) and what it needs to know
GAME = os.path.join(common.ROOT, 'public', 'models')
paint.export(cat, os.path.join(GAME, 'cat.glb'), arm, extra=[light])
with open(os.path.join(GAME, 'cat.json'), 'w') as f:
    json.dump({**paint.game_info(kept['marks'], kept['tail'], kept['join']), 'mouth': mouth, 'clips': clips.INFO}, f, indent=2)
    f.write('\n')
print('CAT game files: public/models/cat.glb, cat.json; atlas', ATLAS)
print('CAT pictures in', common.SHOTS)
