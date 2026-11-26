# Shared by the cat scripts: loading the generated mesh and photographing it as plain clay.
#
# In Blender the cat stands on z = 0, looks along -Y, and its left side is +X.
# (The game's axes are different: there "up" is y and the nose points along +z.)

import math
import os

import bpy
from mathutils import Vector

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
SRC = os.path.join(ROOT, 'model-src', 'barsik-raw.glb')
SHOTS = os.path.join(ROOT, '.shots', 'cat')

# name, where the camera stands (direction from the target), what it looks at, how much it sees
VIEWS = [
    ('front', (0, -1, 0.12), (0, 0, 1.0), 2.5),
    ('quarter', (0.75, -1, 0.3), (0, 0, 1.0), 2.7),
    ('side', (1, 0, 0.08), (0, 0.15, 1.0), 2.9),
    ('back', (0, 1, 0.12), (0, 0, 1.0), 2.5),
    ('top', (0, -0.02, 1), (0, 0.15, 1.0), 2.9),
    ('face', (0.3, -1, 0.05), (0, -0.5, 1.4), 1.25),
    ('chin', (0.55, -1, -0.4), (0, -0.5, 1.25), 1.25),
    ('paws', (0.5, -1, 0.5), (0, -0.2, 0.25), 1.3),
    ('rear', (-0.6, 1, 0.35), (0, 0.4, 0.9), 2.6),
    ('belly', (0.35, -0.25, -1), (0, 0.15, 0.5), 2.6),
    ('rump', (0.45, 1, 0.05), (0, 0.45, 0.5), 1.4),
    ('crotch', (0.15, 1, -0.35), (0, 0.5, 0.38), 0.8),
    ('tailroot', (0.7, 0.75, 0.35), (0, 0.55, 0.95), 0.75),
]


def setup(size=560):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = 'BLENDER_EEVEE'
    scene.render.resolution_x = scene.render.resolution_y = size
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
    mat = bpy.data.materials.get('clay')
    if mat:
        return mat
    mat = bpy.data.materials.new('clay')
    mat.use_nodes = True
    bsdf = next(n for n in mat.node_tree.nodes if n.bl_idname == 'ShaderNodeBsdfPrincipled')
    bsdf.inputs['Base Color'].default_value = (0.62, 0.6, 0.58, 1)
    bsdf.inputs['Roughness'].default_value = 0.85
    return mat


def only(ob):
    """Make `ob` the one selected, active object (what Blender's operators act on)."""
    bpy.context.view_layer.objects.active = ob
    for o in bpy.context.scene.objects:
        o.select_set(o is ob)


def load_cat():
    """The mesh as the generator made it, standing on the floor."""
    bpy.ops.import_scene.gltf(filepath=SRC)
    ob = next(o for o in bpy.context.scene.objects if o.type == 'MESH')
    only(ob)
    bpy.ops.object.parent_clear(type='CLEAR_KEEP_TRANSFORM')
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    ob.location.z -= min(v.co.z for v in ob.data.vertices)
    bpy.ops.object.transform_apply(location=True)
    for extra in [o for o in bpy.context.scene.objects if o.type == 'EMPTY']:
        bpy.data.objects.remove(extra)
    return ob


def shoot(scene, cam, sun, ob, label, views=None, material=None):
    """Pictures of `ob` alone (plain clay unless a material is given), named <label>-<view>.png."""
    os.makedirs(SHOTS, exist_ok=True)
    for other in [o for o in scene.objects if o.type == 'MESH']:
        other.hide_render = other is not ob
    for p in ob.data.polygons:
        p.use_smooth = True
    ob.data.materials.clear()
    ob.data.materials.append(material or clay())
    scene.render.engine = 'BLENDER_EEVEE'
    # colours as they are in the picture: no film-like tone curve
    scene.view_settings.view_transform = 'Standard' if material else 'AgX'
    for name, direction, target, scale in VIEWS:
        if views and name not in views:
            continue
        t = Vector(target)
        cam.location = t + Vector(direction).normalized() * 8
        cam.rotation_euler = (t - cam.location).to_track_quat('-Z', 'Y').to_euler()
        cam.data.ortho_scale = scale
        # the light comes from over the camera's left shoulder in every view: raking enough to show lumps
        sun.rotation_euler = (cam.rotation_euler.to_quaternion() @ Vector((-0.55, 0.5, 1)).normalized().to_track_quat('Z', 'Y')).to_euler()
        scene.render.filepath = os.path.join(SHOTS, f'{label}-{name}.png')
        bpy.ops.render.render(write_still=True)
