# The cat's skeleton and skin weights (issue #66, A.4).
#
# Bones are placed from the body's landmarks, as the game used to place its own: the joints
# sit where the cat bends, measured from its height and where its paws stand. Blender then
# works out the weights from how heat would spread from each bone through the body
# ("automatic weights"), which follows the shape far better than volumes round the bones.
#
# After weighting, every bone is turned to point straight up with no roll. Only the joints
# (bone heads) matter for how the skin moves, and upright bones have the same axes as the
# game: in the exported .glb every bone rests unrotated, so a pose is simply "this bone turns
# so much about x, y, z" — the same tables the game's poses always used, and the game's own
# layers (breathing, the tail's sway, looking at the finger) add to them without conversions.
#
# Skeleton (game names; L/R = the cat's left/right):
#   root                       — the whole body; carries the clips' up-and-down and lean
#   loin → hips                — the back half of the spine: the small of the back from mid-back,
#                                then the pelvis, which carries the hind legs and the tail
#   ribs → chest               — the front half: the ribcage from mid-back, then the shoulders,
#                                which carry the front legs and the neck
#   neck → head                — the neck bends at the shoulders, the head nods at the skull
# With two bones in each half the back bends as a curve (an arch, a curl), not at one point.
#   earL, earR
#   jaw                        — hinged behind the mouth: drops the chin when the cat opens its
#                                mouth (the opening itself is drawn by the game's shader, face.py)
#   flU flL flP / frU frL frP  — front legs: upper arm, forearm, paw
#   hlU hlL hlP / hrU hrL hrP  — hind legs: thigh, shin, paw
#   tail1 … tail8              — a chain from the root (sunk in the rump) to the tip
# No eyelid bones: the eyes and lids are drawn by the game's shader. Paws are one bone each:
# the mesh has no separate toes.
#
# Blender axes: up +Z, nose along -Y, the cat's left +X. Game: x = X, y = Z, z = -Y.

import bpy
from mathutils import Vector

import common
from repair import tail_frame

TAIL_BONES = 8
SPINE_SPLIT = 0.55      # the pelvis / shoulder joint, as a share of the way from mid-back to the hind / front legs


def G(x, y, z):
    """A point given in game space, as a Blender vector."""
    return Vector((x, -z, y))


def paw_spread(ob, H, tail_layer='tail'):
    """How far apart the legs stand: the mean |x| of the soles (as the game measured it)."""
    attr = ob.data.attributes.get(tail_layer)
    xs = [abs(v.co.x) for i, v in enumerate(ob.data.vertices)
          if v.co.z < H * 0.06 and not (attr and attr.data[i].value > 0.5)]
    return sum(xs) / max(1, len(xs))


def joints(ob, marks, tail_m, mouth):
    """
    Each bone: (name, parent, head, tail) in Blender space. The heads are the joints; the
    tails only point the bone along the body part it moves, so the weights follow that part.
    `mouth`: where the mouth is on the cat (face.mouth_3d).
    """
    H, zf, zh, zButt = marks['H'], marks['zf'], marks['zh'], marks['zButt']
    px = paw_spread(ob, H)
    bodyY, legTop, knee, ankle = H * 0.41, H * 0.3, H * 0.15, H * 0.035
    mid = (zf + zh) / 2
    # where the pelvis and the shoulders bend off the middle of the back: a little past halfway to the legs
    pelvis, shoulders = mid + (zh - mid) * SPINE_SPLIT, mid + (zf - mid) * SPINE_SPLIT
    out = [
        ('root', None, G(0, bodyY, mid), G(0, bodyY + 0.15, mid)),
        ('loin', 'root', G(0, bodyY, mid), G(0, bodyY, pelvis)),
        ('hips', 'loin', G(0, bodyY, pelvis), G(0, bodyY, zButt + 0.12)),
        ('ribs', 'root', G(0, bodyY, mid), G(0, bodyY + 0.01, shoulders)),
        ('chest', 'ribs', G(0, bodyY + 0.01, shoulders), G(0, bodyY + 0.03, zf + 0.1)),
        ('neck', 'chest', G(0, H * 0.52, zf - 0.02), G(0, H * 0.62, zf + 0.05)),
        ('head', 'neck', G(0, H * 0.62, zf + 0.05), G(0, H * 0.8, zf + 0.12)),
        ('earL', 'head', G(px * 1.15, H * 0.83, zf + 0.02), G(px * 1.45, H * 0.99, zf)),
        ('earR', 'head', G(-px * 1.15, H * 0.83, zf + 0.02), G(-px * 1.45, H * 0.99, zf)),
        ('jaw', 'head', G(0, mouth['y'] - 0.02, mouth['z'] - 0.3), G(0, mouth['y'] - 0.12, mouth['z'] - 0.05)),
    ]
    for leg, side, z, parent in (('fl', 1, zf, 'chest'), ('fr', -1, zf, 'chest'), ('hl', 1, zh, 'hips'), ('hr', -1, zh, 'hips')):
        x = px * side
        out += [
            (leg + 'U', parent, G(x, legTop, z), G(x, knee, z)),
            (leg + 'L', leg + 'U', G(x, knee, z), G(x, ankle, z + 0.02)),
            (leg + 'P', leg + 'L', G(x, ankle, z + 0.02), G(x, 0.0, z + 0.1)),
        ]
    frame = tail_frame(tail_m)
    step = frame['along'] * (frame['length'] / TAIL_BONES)
    for k in range(TAIL_BONES):
        out.append((f'tail{k + 1}', f'tail{k}' if k else 'hips', frame['root'] + step * k, frame['root'] + step * (k + 1)))
    return out


def build(cat, marks, tail_m, mouth, jaw):
    """
    An armature for the cat, the cat parented to it with automatic weights. Returns the armature.
    `mouth`: where the mouth is (face.mouth_3d); `jaw`: how much each point follows the jaw
    (face.jaw_weights). The heat would spread the jaw over the whole lower face, so the jaw is
    left out of it and given its own weights afterwards.
    """
    data = bpy.data.armatures.new('rig')
    arm = bpy.data.objects.new('rig', data)
    bpy.context.scene.collection.objects.link(arm)
    common.only(arm)
    bpy.ops.object.mode_set(mode='EDIT')
    defs = joints(cat, marks, tail_m, mouth)
    for name, parent, head, tail in defs:
        b = data.edit_bones.new(name)
        b.head, b.tail = head, tail
        if parent:
            b.parent = data.edit_bones[parent]
        b.use_deform = name not in ('root', 'jaw')
    bpy.ops.object.mode_set(mode='OBJECT')

    for o in bpy.context.scene.objects:
        o.select_set(o is cat or o is arm)
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.parent_set(type='ARMATURE_AUTO')
    arm.data.bones['jaw'].use_deform = True
    jawed = give_jaw(cat, jaw)
    report = fix_weights(cat, arm, marks['H']) + f', {jawed} points follow the jaw'

    upright(arm)
    return arm, report


def give_jaw(cat, jaw):
    """Each point's share `jaw[i]` goes to the jaw, the bones it had keep the rest. Returns how many points."""
    grp = cat.vertex_groups.get('jaw') or cat.vertex_groups.new(name='jaw')
    n = 0
    for v in cat.data.vertices:
        w = float(jaw[v.index])
        if w <= 1e-3:
            continue
        for g in v.groups:
            g.weight *= 1 - w
        grp.add([v.index], w, 'REPLACE')
        n += 1
    return n


def fix_weights(cat, arm, H):
    """
    Clean up what the heat left: points no bone reached go to the nearest bone; every point
    keeps its four strongest bones (all a game engine takes) and its weights add up to one.
    """
    groups = {g.index: g.name for g in cat.vertex_groups}
    bones = {b.name: (arm.matrix_world @ b.head_local, arm.matrix_world @ b.tail_local) for b in arm.data.bones if b.use_deform}

    def nearest(p):
        def dist(seg):
            a, b = seg
            ab = b - a
            t = max(0.0, min(1.0, (p - a).dot(ab) / max(ab.length_squared, 1e-9)))
            return (a + ab * t - p).length
        return min(bones, key=lambda n: dist(bones[n]))

    orphans = 0
    for v in cat.data.vertices:
        if not any(g.weight > 1e-4 and groups.get(g.group) in bones for g in v.groups):
            name = nearest(v.co)
            grp = cat.vertex_groups.get(name) or cat.vertex_groups.new(name=name)
            grp.add([v.index], 1.0, 'REPLACE')
            orphans += 1
    moved = fade_leg_tops(cat, H)
    common.only(cat)
    bpy.ops.object.vertex_group_limit_total(group_select_mode='ALL', limit=4)
    bpy.ops.object.vertex_group_normalize_all(group_select_mode='ALL', lock_active=False)
    return f'{len(bones)} bones weighted, {orphans} points no bone reached given to the nearest, {moved} points over the legs given back to the body'


# The heat lets each upper leg reach far up the body: the upper arm over the shoulder blade, the
# thigh over the haunch. When the leg swings (sitting, the front legs stand under a body leaning
# back) that skin turns with the leg and folds, and the first stripe behind the head broke into a
# zigzag (checked: with the upper arms straight the stripe is straight; with the neck straight
# it is not). Above the top of the leg its weight fades out, handed to the body bone it hangs
# from, so the body above a leg follows the body and only bends gently into the leg.
LEG_TOP_FADE = (0.33, 0.43)         # from … to, × the cat's height: the upper leg's weight goes from whole to none


def fade_leg_tops(cat, H):
    """Hand each upper leg's weight above LEG_TOP_FADE to the bone it hangs from. Returns how many points changed."""
    lo, hi = LEG_TOP_FADE[0] * H, LEG_TOP_FADE[1] * H
    groups = cat.vertex_groups
    moved = 0
    for leg, body in (('flU', 'chest'), ('frU', 'chest'), ('hlU', 'hips'), ('hrU', 'hips')):
        if leg not in groups or body not in groups:
            continue
        g_leg, g_body = groups[leg], groups[body]
        for v in cat.data.vertices:
            z = v.co.z
            if z <= lo:
                continue
            w = next((g.weight for g in v.groups if g.group == g_leg.index), 0.0)
            if w <= 0:
                continue
            k = min(1.0, (z - lo) / (hi - lo))
            k = k * k * (3 - 2 * k)
            give = w * k
            have = next((g.weight for g in v.groups if g.group == g_body.index), 0.0)
            g_leg.add([v.index], w - give, 'REPLACE')
            g_body.add([v.index], have + give, 'REPLACE')
            moved += 1
    return moved


LIGHT_TRIANGLES = 10000


def light_copy(cat, arm):
    """
    A light copy of the weighted cat (about LIGHT_TRIANGLES triangles) on the same skeleton, for
    what does not need the full mesh: the fur shells, which only show along the outline, and the
    shadow. Drawn once per shell and once for the shadow, the full 41 thousand triangles would
    put the cat alone over the scene's budget (spec 01). Simplified by collapsing edges, keeping
    the atlas seams; the skin weights are carried over and cleaned up as the full mesh's are.
    Returns the copy (named cat_light).
    """
    light = cat.copy()
    light.data = cat.data.copy()
    light.name = light.data.name = 'cat_light'
    bpy.context.scene.collection.objects.link(light)
    for m in list(light.modifiers):
        if m.type == 'ARMATURE':
            light.modifiers.remove(m)
    tris = sum(len(p.vertices) - 2 for p in light.data.polygons)
    dec = light.modifiers.new('light', 'DECIMATE')
    dec.decimate_type = 'COLLAPSE'
    dec.ratio = min(1.0, LIGHT_TRIANGLES / tris)
    dec.delimit = {'UV'}
    common.only(light)
    bpy.ops.object.modifier_apply(modifier=dec.name)
    skin = light.modifiers.new('rig', 'ARMATURE')
    skin.object = arm
    bpy.ops.object.vertex_group_limit_total(group_select_mode='ALL', limit=4)
    bpy.ops.object.vertex_group_normalize_all(group_select_mode='ALL', lock_active=False)
    if 'tail' in light.data.attributes:            # only the full mesh's fallback skeleton uses the tail mark
        light.data.attributes.remove(light.data.attributes['tail'])
    after = sum(len(p.vertices) - 2 for p in light.data.polygons)
    return light, f'light copy for fur and shadow: {after} triangles (of {tris})'


def upright(arm):
    """Point every bone straight up with no roll (see the top of this file); the joints stay put."""
    common.only(arm)
    bpy.ops.object.mode_set(mode='EDIT')
    for b in arm.data.edit_bones:
        b.use_connect = False
    for b in arm.data.edit_bones:
        b.tail = b.head + Vector((0, 0, 0.08))
        b.roll = 0
    bpy.ops.object.mode_set(mode='OBJECT')
