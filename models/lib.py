# Helpers for building the game's models in Blender (see models/build.py).
#
# Conventions every prop follows, so the game can treat them all alike:
#   - Units are the game's: the cat is about 2 tall. A prop is modelled at its final size,
#     standing on z = 0 with its middle on the z axis. Blender's -Y is the side that faces
#     the player.
#   - A material named "felt:<anything>" becomes the game's shared felt material in that
#     colour; anything else is used as exported.
#   - UVs are in world scale (one texture tile = UV_TILE units), so the same felt texture
#     has the same grain on every prop.
#   - Soft shadow in creases is baked into the vertex colours ("Color").

import math
import os
import random

import bmesh
import bpy
from mathutils import Vector

UV_TILE = 0.4


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def linear(hex_colour):
    """'#f7ecdc' as the linear RGBA Blender's shaders expect."""
    h = hex_colour.lstrip('#')
    def chan(i):
        c = int(h[i:i + 2], 16) / 255
        return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4
    return (chan(0), chan(2), chan(4), 1.0)


def material(name, hex_colour, roughness=1.0, shaded=True):
    """A plain material; unless `shaded` is off, its colour is multiplied by the baked vertex shadow."""
    mat = bpy.data.materials.get(name)
    if mat:
        return mat
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    tree = mat.node_tree
    bsdf = next(n for n in tree.nodes if n.bl_idname == 'ShaderNodeBsdfPrincipled')
    bsdf.inputs['Roughness'].default_value = roughness
    if not shaded:
        bsdf.inputs['Base Color'].default_value = linear(hex_colour)
        return mat
    shade = tree.nodes.new('ShaderNodeVertexColor')
    shade.layer_name = 'Color'
    mix = tree.nodes.new('ShaderNodeMix')
    mix.data_type = 'RGBA'
    mix.blend_type = 'MULTIPLY'
    mix.inputs['Factor'].default_value = 1.0
    mix.inputs['A'].default_value = linear(hex_colour)
    tree.links.new(shade.outputs['Color'], mix.inputs['B'])
    tree.links.new(mix.outputs['Result'], bsdf.inputs['Base Color'])
    # kept on the material too, for exporters and tools that do not read the node tree
    mat.diffuse_color = linear(hex_colour)
    return mat


def _finish(name, bm, materials):
    """Turn a bmesh into a smooth-shaded object with outward normals, world-scale UVs and a colour layer."""
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    for f in bm.faces:
        f.smooth = True
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    for m in materials:
        me.materials.append(m)
    me.color_attributes.new(name='Color', type='FLOAT_COLOR', domain='CORNER')
    for c in me.color_attributes['Color'].data:
        c.color = (1, 1, 1, 1)
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    return ob


def lathe(name, profile, materials, slot_of=lambda i: 0, segments=48):
    """
    Spin a profile round the z axis. `profile` is a list of (radius, z) from one end to the
    other; a point with radius 0 closes that end. `slot_of(i)` gives the material slot of the
    band between profile points i and i + 1.
    """
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new('UVMap')
    rings, along, run = [], [], 0.0
    for i, (r, z) in enumerate(profile):
        if i:
            run += math.hypot(r - profile[i - 1][0], z - profile[i - 1][1])
        along.append(run)
        if r <= 1e-9:
            rings.append([bm.verts.new((0, 0, z))])
        else:
            rings.append([bm.verts.new((r * math.cos(2 * math.pi * k / segments), r * math.sin(2 * math.pi * k / segments), z)) for k in range(segments)])
    r_max = max(r for r, _ in profile)
    u_of = lambda k: (2 * math.pi * r_max * k / segments) / UV_TILE
    for i in range(len(profile) - 1):
        a, b = rings[i], rings[i + 1]
        va, vb = along[i] / UV_TILE, along[i + 1] / UV_TILE
        for k in range(segments):
            k2 = (k + 1) % segments
            if len(a) == 1 and len(b) == 1:
                continue
            if len(a) == 1:
                corners = [(a[0], u_of(k + 0.5), va), (b[k], u_of(k), vb), (b[k2], u_of(k + 1), vb)]
            elif len(b) == 1:
                corners = [(a[k], u_of(k), va), (a[k2], u_of(k + 1), va), (b[0], u_of(k + 0.5), vb)]
            else:
                corners = [(a[k], u_of(k), va), (a[k2], u_of(k + 1), va), (b[k2], u_of(k + 1), vb), (b[k], u_of(k), vb)]
            face = bm.faces.new([c[0] for c in corners])
            face.material_index = slot_of(i)
            for loop, (_, u, v) in zip(face.loops, corners):
                loop[uv].uv = (u, v)
    return _finish(name, bm, materials)


def blob(name, radius, scale, materials, subdivisions=1, at=(0, 0, 0), spin=(0, 0, 0)):
    """A rounded lump: an icosphere squashed by `scale`, moved to `at`."""
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=subdivisions, radius=radius)
    uv = bm.loops.layers.uv.new('UVMap')
    for f in bm.faces:
        for loop in f.loops:
            p = loop.vert.co
            loop[uv].uv = ((p.x + p.y) / UV_TILE, p.z / UV_TILE)
    ob = _finish(name, bm, materials)
    ob.scale = scale
    ob.rotation_euler = spin
    ob.location = at
    return ob


def join(name, objects):
    """Merge objects into one mesh called `name` (their material slots are kept apart)."""
    for o in bpy.context.scene.objects:
        o.select_set(False)
    for o in objects:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objects[0]
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    if len(objects) > 1:
        bpy.ops.object.join()
    ob = bpy.context.view_layer.objects.active
    ob.name = name
    ob.data.name = name
    return ob


def bake_shadow(objects, strength=0.55, samples=96):
    """
    Bake ambient occlusion into the vertex colours of `objects`: creases and the insides of
    things get darker, as does where a thing meets the floor. `strength` 0 = no effect.
    """
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    scene.cycles.device = 'CPU'
    scene.cycles.samples = samples
    scene.render.bake.target = 'VERTEX_COLORS'
    floor_mesh = bpy.data.meshes.new('bake-floor')
    floor_mesh.from_pydata([(-20, -20, 0), (20, -20, 0), (20, 20, 0), (-20, 20, 0)], [], [(0, 1, 2, 3)])
    floor = bpy.data.objects.new('bake-floor', floor_mesh)
    scene.collection.objects.link(floor)
    for ob in objects:
        for o in scene.objects:
            o.select_set(False)
        ob.select_set(True)
        bpy.context.view_layer.objects.active = ob
        ob.data.color_attributes.active_color = ob.data.color_attributes['Color']
        bpy.ops.object.bake(type='AO')
        for c in ob.data.color_attributes['Color'].data:
            v = 1 - strength * (1 - min(1.0, c.color[0]))
            c.color = (v, v, v, 1)
    bpy.data.objects.remove(floor)
    bpy.data.meshes.remove(floor_mesh)


def triangles(objects):
    return sum(sum(len(p.vertices) - 2 for p in ob.data.polygons) for ob in objects)


def export(path, objects):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    for o in bpy.context.scene.objects:
        o.select_set(o in objects)
    bpy.ops.export_scene.gltf(
        filepath=path, export_format='GLB', use_selection=True, export_yup=True, export_apply=True,
        export_vertex_color='ACTIVE', export_active_vertex_color_when_no_material=True,
    )


def preview(path, objects, size=640):
    """A picture of the finished prop from the front and a little above, for checking by eye."""
    scene = bpy.context.scene
    os.makedirs(os.path.dirname(path), exist_ok=True)
    lo, hi = Vector((1e9,) * 3), Vector((-1e9,) * 3)
    for ob in objects:
        for corner in ob.bound_box:
            p = ob.matrix_world @ Vector(corner)
            lo = Vector(map(min, lo, p)); hi = Vector(map(max, hi, p))
    centre, reach = (lo + hi) / 2, (hi - lo).length
    cam = bpy.data.objects.new('preview-cam', bpy.data.cameras.new('preview-cam'))
    scene.collection.objects.link(cam)
    cam.data.lens = 70
    cam.location = centre + Vector((0.55, -1.0, 0.62)).normalized() * reach * 2.6
    cam.rotation_euler = (centre - cam.location).to_track_quat('-Z', 'Y').to_euler()
    scene.camera = cam
    sun = bpy.data.objects.new('preview-sun', bpy.data.lights.new('preview-sun', 'SUN'))
    sun.data.energy = 3.0
    sun.rotation_euler = (math.radians(50), 0, math.radians(35))
    scene.collection.objects.link(sun)
    world = bpy.data.worlds.new('preview-world')
    world.use_nodes = True
    background = next(n for n in world.node_tree.nodes if n.bl_idname == 'ShaderNodeBackground')
    background.inputs['Color'].default_value = (0.9, 0.8, 0.72, 1)
    background.inputs['Strength'].default_value = 1.2
    scene.world = world
    floor_mesh = bpy.data.meshes.new('preview-floor')
    floor_mesh.from_pydata([(-9, -9, 0), (9, -9, 0), (9, 9, 0), (-9, 9, 0)], [], [(0, 1, 2, 3)])
    floor = bpy.data.objects.new('preview-floor', floor_mesh)
    floor_mesh.materials.append(material('preview:floor', '#c9805a', shaded=False))
    scene.collection.objects.link(floor)
    scene.render.engine = 'BLENDER_EEVEE'
    scene.render.resolution_x = scene.render.resolution_y = size
    scene.render.filepath = path
    bpy.ops.render.render(write_still=True)
    for o in (cam, sun, floor):
        bpy.data.objects.remove(o)


def rng(seed):
    return random.Random(seed)
