# Looks at the cat's mesh the way a sculptor would: no colour, plain clay, one light,
# from every side. Renders the mesh as it came from the generator and, next to it, a
# first attempt at cleaning the surface. Pictures go to .shots/cat/.
#
#   blender -b --factory-startup -P models/cat/inspect.py
#
# In Blender the cat stands on z = 0, looks along -Y, and its left side is +X.

import math
import os
import sys

import bpy
from mathutils import Vector

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
SRC = os.path.join(ROOT, 'model-src', 'barsik-raw.glb')
OUT = os.path.join(ROOT, '.shots', 'cat')

# name, where the camera stands (direction from the target), what it looks at, how much it sees
VIEWS = [
    ('front', (0, -1, 0.12), (0, 0, 1.0), 2.5),
    ('quarter', (0.75, -1, 0.3), (0, 0, 1.0), 2.7),
    ('side', (1, 0, 0.08), (0, 0, 1.0), 2.7),
    ('back', (0, 1, 0.12), (0, 0, 1.0), 2.5),
    ('top', (0, -0.02, 1), (0, 0, 1.0), 2.5),
    ('face', (0.3, -1, 0.05), (0, -0.5, 1.4), 1.25),
    ('chin', (0.55, -1, -0.4), (0, -0.5, 1.25), 1.25),
    ('paws', (0.5, -1, 0.5), (0, -0.2, 0.25), 1.3),
]


def setup():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = 'BLENDER_EEVEE'
    scene.render.resolution_x = scene.render.resolution_y = 560
    world = bpy.data.worlds.new('w')
    world.use_nodes = True
    bg = next(n for n in world.node_tree.nodes if n.bl_idname == 'ShaderNodeBackground')
    bg.inputs['Color'].default_value = (0.55, 0.45, 0.4, 1)
    bg.inputs['Strength'].default_value = 0.55
    scene.world = world
    sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN'))
    sun.data.energy = 3.2
    sun.data.angle = math.radians(8)
    scene.collection.objects.link(sun)
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
    cam.data.type = 'ORTHO'
    scene.collection.objects.link(cam)
    scene.camera = cam
    return scene, cam, sun


def clay():
    mat = bpy.data.materials.new('clay')
    mat.use_nodes = True
    bsdf = next(n for n in mat.node_tree.nodes if n.bl_idname == 'ShaderNodeBsdfPrincipled')
    bsdf.inputs['Base Color'].default_value = (0.62, 0.6, 0.58, 1)
    bsdf.inputs['Roughness'].default_value = 0.85
    return mat


def load_cat():
    bpy.ops.import_scene.gltf(filepath=SRC)
    ob = next(o for o in bpy.context.scene.objects if o.type == 'MESH')
    bpy.context.view_layer.objects.active = ob
    for o in bpy.context.scene.objects:
        o.select_set(o is ob)
    bpy.ops.object.parent_clear(type='CLEAR_KEEP_TRANSFORM')
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    lowest = min((ob.matrix_world @ v.co).z for v in ob.data.vertices)
    ob.location.z -= lowest
    bpy.ops.object.transform_apply(location=True)
    return ob


def cleaned(source):
    """A first try: rebuild the surface at an even density, relax it, bring the triangle count down."""
    ob = source.copy()
    ob.data = source.data.copy()
    bpy.context.scene.collection.objects.link(ob)
    bpy.context.view_layer.objects.active = ob
    for o in bpy.context.scene.objects:
        o.select_set(o is ob)
    remesh = ob.modifiers.new('remesh', 'REMESH')
    remesh.mode = 'VOXEL'
    remesh.voxel_size = 0.013
    bpy.ops.object.modifier_apply(modifier=remesh.name)
    smooth = ob.modifiers.new('smooth', 'SMOOTH')
    smooth.factor = 0.5
    smooth.iterations = 5
    bpy.ops.object.modifier_apply(modifier=smooth.name)
    tris = sum(len(p.vertices) - 2 for p in ob.data.polygons)
    dec = ob.modifiers.new('decimate', 'DECIMATE')
    dec.ratio = min(1.0, 34000 / tris)
    bpy.ops.object.modifier_apply(modifier=dec.name)
    return ob


def shoot(scene, cam, sun, ob, label):
    for other in [o for o in scene.objects if o.type == 'MESH']:
        other.hide_render = other is not ob
    for p in ob.data.polygons:
        p.use_smooth = True
    ob.data.materials.clear()
    ob.data.materials.append(bpy.data.materials.get('clay') or clay())
    for name, direction, target, scale in VIEWS:
        t = Vector(target)
        cam.location = t + Vector(direction).normalized() * 8
        cam.rotation_euler = (t - cam.location).to_track_quat('-Z', 'Y').to_euler()
        cam.data.ortho_scale = scale
        # the light comes from over the camera's left shoulder in every view: raking enough to show lumps
        sun.rotation_euler = (cam.rotation_euler.to_quaternion() @ Vector((-0.55, 0.5, 1)).normalized().to_track_quat('Z', 'Y')).to_euler()
        scene.render.filepath = os.path.join(OUT, f'{label}-{name}.png')
        bpy.ops.render.render(write_still=True)


scene, cam, sun = setup()
os.makedirs(OUT, exist_ok=True)
raw = load_cat()
size = [max(v.co[i] for v in raw.data.vertices) - min(v.co[i] for v in raw.data.vertices) for i in range(3)]
print(f'CAT raw: {len(raw.data.polygons)} faces, size x {size[0]:.2f} y {size[1]:.2f} z {size[2]:.2f}')
shoot(scene, cam, sun, raw, 'raw')
clean = cleaned(raw)
print(f'CAT cleaned: {sum(len(p.vertices) - 2 for p in clean.data.polygons)} triangles')
shoot(scene, cam, sun, clean, 'clean')
print('CAT pictures in', OUT)
