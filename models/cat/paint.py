# Paints the cat: bakes the reference pictures into one texture (an atlas) on the repaired mesh.
#
# The game projects five pictures onto the cat in a shader, every frame (src/cat3d.ts). This
# does the same projection once, here, and adds what a shader cannot afford:
#   - each picture paints only what its camera actually sees, so the inside of a leg no longer
#     gets the colour of the leg in front of it;
#   - what no picture sees (under the belly, between the legs) is filled in from the fur
#     around it, spread over the surface, instead of being smeared from the side pictures.
# The projection itself (scales, the landmark warp of the side pictures, the face from the
# front picture only, the tail from the strip of the top picture) follows the shader; keep the
# two in step until the game switches to this texture.
#
# Game space vs Blender: game x = Blender x, game y = Blender z, game z = -Blender y.

import json
import math
import os

import bmesh
import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

import common
from repair import TAIL_UP, tail_frame

PICTURES = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'pictures')    # made by scripts/bake-model.mjs
INFO = os.path.join(PICTURES, 'barsik.json')
PICTURE = os.path.join(PICTURES, 'tex-{}.webp')
VIEWS = ['front', 'back', 'left', 'right', 'top']
# from the surface towards each picture's camera, in Blender space
TOWARDS = {'front': (0, -1, 0), 'back': (0, 1, 0), 'left': (1, 0, 0), 'right': (-1, 0, 0), 'top': (0, 0, 1)}


def sstep(a, b, v):
    t = np.clip((v - a) / (b - a), 0.0, 1.0)
    return t * t * (3 - 2 * t)


def to_game(a):
    """(N, 3) Blender coordinates → game coordinates."""
    return np.stack([a[:, 0], a[:, 2], -a[:, 1]], axis=1)


def landmarks(bm, m):
    """Where the projection is anchored, measured on the mesh as cat3d.ts measures it (game space).
    Taken before the stub and the tail are touched, as the game does."""
    xs = [v.co.x for v in bm.verts]
    return {'H': m['H'], 'nose': -m['y_nose'], 'zf': -m['y_front'], 'zh': -m['y_hind'],
            'zButt': -m['y_rump'], 'zStub': -m['y_stub'], 'x0': min(xs), 'x1': max(xs)}


def load_picture(path, channels=3):
    """A picture as a float array, row 0 at the top, values exactly as stored (no colour management).
    channels=4 keeps the alpha."""
    im = bpy.data.images.load(path)
    im.colorspace_settings.name = 'Non-Color'
    w, h = im.size
    px = np.empty(w * h * 4, np.float32)
    im.pixels.foreach_get(px)
    return px.reshape(h, w, 4)[::-1, :, :channels].copy()


def sample(img, u, v):
    """Bilinear lookup; u across, v down from the top, both 0..1."""
    h, w, _ = img.shape
    x = np.clip(u * w - 0.5, 0, w - 1.001)
    y = np.clip(v * h - 0.5, 0, h - 1.001)
    x0, y0 = x.astype(np.int32), y.astype(np.int32)
    fx, fy = (x - x0)[:, None], (y - y0)[:, None]
    return (img[y0, x0] * (1 - fx) * (1 - fy) + img[y0, x0 + 1] * fx * (1 - fy)
            + img[y0 + 1, x0] * (1 - fx) * fy + img[y0 + 1, x0 + 1] * fx * fy)


FUR_PATCH = (0.38, 0.2, 0.62, 0.34)    # (u0, v0, u1, v1) of plain fur on the back of the head, in the back picture


def box_blur(a, r):
    """Mean over a (2r+1)² square, edges mirrored."""
    for axis in (0, 1):
        pad = [(0, 0), (0, 0)]
        pad[axis] = (r + 1, r)
        c = np.cumsum(np.pad(a, pad, mode='reflect'), axis=axis)
        a = (np.take(c, range(2 * r + 1, c.shape[axis]), axis=axis) - np.take(c, range(0, c.shape[axis] - 2 * r - 1), axis=axis)) / (2 * r + 1)
    return a


def fur_swatch(img, box):
    """The fine detail of a patch of fur (its shading taken out), mirrored into a seamless square tile."""
    h, w, _ = img.shape
    u0, v0, u1, v1 = box
    lum = img[int(v0 * h):int(v1 * h), int(u0 * w):int(u1 * w)] @ np.array([0.3, 0.59, 0.11], np.float32)
    side = min(lum.shape)
    lum = lum[:side, :side]
    detail = lum / np.maximum(box_blur(lum, 6), 1e-3)
    tile = np.concatenate([detail, detail[:, ::-1]], axis=1)
    return np.concatenate([tile, tile[::-1]], axis=0)


class Pictures:
    """The five pictures and how each is laid over the cat (the shader's uniforms, computed the same way)."""

    def __init__(self, marks):
        V = json.load(open(INFO))['views']
        self.img = {k: load_picture(PICTURE.format(k)) for k in VIEWS}
        H = self.H = marks['H']
        self.cx = (marks['x0'] + marks['x1']) / 2
        scale = lambda v: (v['v1'] - v['v0']) / H
        F, B, L, R, T = V['front'], V['back'], V['left'], V['right'], V['top']
        self.F = ((F['u0'] + F['u1']) / 2, scale(F), F['v1'])
        self.B = ((B['u0'] + B['u1']) / 2, scale(B), B['v1'])
        self.L = (L['v1'], scale(L))
        self.R = (R['v1'], scale(R))
        # side pictures: nose, front paw, hind paw, end of the rump (the drawn tail is not used)
        self.UL = [L['u0'], L['paws'][0], L['paws'][-1], L['bodyR'], L['bodyR'] + 0.035]
        self.UR = [R['u1'], R['paws'][-1], R['paws'][0], R['bodyL'], R['bodyL'] - 0.035]
        self.uZ = [marks['nose'], marks['zf'], marks['zh'], marks['zButt'], marks['zStub']]
        end = T['bodyEnd']
        self.T = ((T['u0'] + T['u1']) / 2, (T['u1'] - T['u0']) / (marks['x1'] - marks['x0']))
        self.uZT = [marks['nose'], marks['zButt'], marks['zStub']]
        self.uVT = [T['v0'], end, end + 0.02]
        self.tail = (T['tail']['u'], T['tail']['half'], end + 0.012, T['v1'] - 0.004)
        bw, bh = B['u1'] - B['u0'], B['v1'] - B['v0']
        self.back_tail = (B['u0'] + 0.51 * bw, 0.2165 * bw, B['v0'] + 0.5 * bh, B['v0'] + 0.885 * bh)
        self.face = np.array([0, H * 0.69, marks['zf'] + 0.16])
        self.zf = marks['zf']
        self.fur = fur_swatch(self.img['back'], FUR_PATCH)
        self.fur_px = self.img['front'].shape[0] * self.F[1]     # picture pixels per unit of the cat

    def warp(self, z, us):
        out = np.empty_like(z)
        done = np.zeros(z.shape, bool)
        uZ = self.uZ
        for i in range(4):
            sel = ~done & ((z >= uZ[i + 1]) | (i == 3))
            t = (uZ[i] - z[sel]) / max(1e-4, uZ[i] - uZ[i + 1])
            out[sel] = us[i] + (us[i + 1] - us[i]) * t
            done |= sel
        return out

    def untail(self, u, v):
        """The back picture has the tail lying over the rump: show the fur beside it instead."""
        cu, half, vt, vb = self.back_tail
        du = u - cu
        a = np.abs(du)
        m = (1 - sstep(half - 0.004, half + 0.012, a)) * sstep(vt, vt + 0.05, v) * (1 - sstep(vb, vb + 0.03, v))
        folded = half + 0.012 + (half - a) * 0.6
        return cu + np.where(du < 0, -1.0, 1.0) * (a + (folded - a) * m)

    def colour(self, p, n, vis):
        """
        Colour of the fur at points p with normals n (game space), and how well the pictures
        see it there (0 = no picture sees it). vis: (N, 5) how visible each point is from
        each picture's camera, in VIEWS order. Also returns each picture's weight (N, 5).
        """
        H = self.H
        nx, ny, nz = n[:, 0], n[:, 1], n[:, 2]
        wF, wB = np.maximum(nz, 0) ** 2.5, np.maximum(-nz, 0) ** 2.5
        wL, wR = np.maximum(nx, 0) ** 2.5, np.maximum(-nx, 0) ** 2.5
        # the face (eyes, nose, muzzle) is painted from the front picture only
        fq = (p - self.face) / np.array([0.46, 0.34, 1.0])
        face = (1 - sstep(0.75, 1.0, np.hypot(fq[:, 0], fq[:, 1]))) * sstep(0.0, 0.1, fq[:, 2])
        wF = wF + (1 - wF) * face
        wB, wL, wR = wB * (1 - face), wL * (1 - face), wR * (1 - face)
        # the back and the crown are seen best from above; the forehead mark belongs to the front picture
        wT = np.maximum(ny, 0) ** 3 * 1.6 * (1 - face) * sstep(H * 0.3, H * 0.42, p[:, 1])
        wT *= 1 + (sstep(self.face[2] - 0.12, self.face[2] - 0.42, p[:, 2]) - 1) * sstep(H * 0.5, H * 0.56, p[:, 1])
        w = np.stack([wF, wB, wL, wR, wT], axis=1) * vis
        seen = w.sum(axis=1)
        # Round the back of the neck the pictures do not fit: the back picture puts the lit lower
        # rim of the head there as a pale collar, the top one the edge of the head. Leave that
        # band to the fill. It follows the neck crease of repair.py (low under the chin, high at
        # the back) and reaches up over the head's lower rim; the face and the sides of the head
        # keep their pictures.
        crease = np.clip(0.455 * H + 0.39 * ((self.zf - 0.12) - p[:, 2]), 0.455 * H, 0.57 * H) + 0.02 * H
        # (only as far back as the head reaches: the top of the back is at the same height and keeps its stripes)
        collar = ((1 - sstep(0.05 * H, 0.09 * H, np.abs(p[:, 1] - crease))) * sstep(self.zf - 0.15, self.zf - 0.35, p[:, 2])
                  * sstep(self.zf - 0.65, self.zf - 0.5, p[:, 2]) * (1 - sstep(0.6, 0.85, np.abs(nx))))
        seen = seen * (1 - collar)

        # look up colour slightly inside the surface: the edges of each picture are fuzzy fur tips
        s = p - n * 0.035
        sx, sy, sz = s[:, 0] - self.cx, s[:, 1], s[:, 2]
        (fu, fs, fv), (bu, bs, bv) = self.F, self.B
        cols = [
            sample(self.img['front'], fu + sx * fs, fv - sy * fs),
            sample(self.img['back'], self.untail(bu - sx * bs, bv - sy * bs), bv - sy * bs),
            sample(self.img['left'], self.warp(sz, self.UL), self.L[0] - sy * self.L[1]),
            sample(self.img['right'], self.warp(sz, self.UR), self.R[0] - sy * self.R[1]),
        ]
        z0, z1, z2 = self.uZT
        v0, v1, v2 = self.uVT
        tz = np.where(sz >= z1, v0 + (v1 - v0) * (z0 - sz) / max(1e-4, z0 - z1), v1 + (v2 - v1) * (z1 - sz) / max(1e-4, z1 - z2))
        cols.append(sample(self.img['top'], self.T[0] - sx * self.T[1], tz))
        ww = w + 1e-5                       # nobody sees it: an even mix, replaced by the fill later
        col = sum(c * ww[:, k:k + 1] for k, c in enumerate(cols)) / ww.sum(axis=1, keepdims=True)
        return col, seen, w

    def grain(self, p, n):
        """
        The fill is spread between the mesh's points, so it comes out smooth, without fur. Give it
        the fur of the pictures: the fine light-and-dark of a plain patch of fur on the back of the
        head, laid over the surface from three sides (by which way it faces), as a multiplier around 1.
        """
        g = self.fur
        size = g.shape[0]
        a = np.abs(n) ** 4
        a /= a.sum(axis=1, keepdims=True)
        q = (p * self.fur_px).astype(np.int64) % size
        return (a[:, 0] * g[q[:, 2], q[:, 1]] + a[:, 1] * g[q[:, 0], q[:, 2]] + a[:, 2] * g[q[:, 0], q[:, 1]])[:, None]

    def tail_colour(self, along, across):
        """The tail: the strip of the top picture that shows it, wrapped around the tube."""
        u, half, v_root, v_tip = self.tail
        return sample(self.img['top'], u + half * 0.8 * across, v_root + (v_tip - v_root) * along)


SOLE = os.path.join(PICTURES, 'tex-sole.webp')    # optional, from the owner's paw-sole.png (scripts/sole.mjs)
SOLE_HEIGHT = 0.04      # the flat bottom of a paw: points this close to the floor that face down


class Soles:
    """
    The picture of a paw sole (pink pads on cream fur, seen from below with the toes at the
    top) laid over the flat bottom of each paw. No reference picture sees the soles, so
    without it they are the cream fill. The generated paws end in flat bottoms (about
    0.28 x 0.33, measured): each one's box gets the whole picture, mirrored for the right paws.
    """

    def __init__(self, co, nr, marks):
        self.img = load_picture(SOLE, 4)
        flat = (co[:, 1] < SOLE_HEIGHT) & (nr[:, 1] < -0.5)
        mid_z, mid_x = (marks['zf'] + marks['zh']) / 2, (marks['x0'] + marks['x1']) / 2
        self.boxes = []
        for front in (True, False):
            for left in (True, False):
                p = co[flat & ((co[:, 2] > mid_z) == front) & ((co[:, 0] > mid_x) == left)]
                if len(p) < 20:
                    raise RuntimeError(f'no flat sole under the {"front" if front else "hind"} {"left" if left else "right"} paw')
                self.boxes.append((p[:, 0].min(), p[:, 0].max(), p[:, 2].min(), p[:, 2].max(), not left))

    def over(self, col, p, n):
        """col (N, 3) at points p with normals n, with the sole picture laid over the soles."""
        out = col.copy()
        for x0, x1, z0, z1, mirror in self.boxes:
            # seen from below with the toes at the top, the cat's left is on the picture's right
            u = (p[:, 0] - x0) / (x1 - x0)
            u = 1 - u if mirror else u
            v = (z1 - p[:, 2]) / (z1 - z0)
            on = (u >= 0) & (u <= 1) & (v >= 0) & (v <= 1) & (p[:, 1] < SOLE_HEIGHT + 0.03)
            px = sample(self.img, u[on], v[on])
            # the picture's outline, and only where the paw faces the floor: its sides keep the drawn toes
            a = px[:, 3:4] * sstep(0.4, 0.8, -n[on, 1])[:, None]
            out[on] = out[on] * (1 - a) + px[:, :3] * a
        return out


def tail_coords(bm, m):
    """For every point: how far along the tail it is (0..1, -1 on the body) and where across it (-1..1, sideways)."""
    layer = bm.verts.layers.float['tail']
    frame = tail_frame(m)
    root, along_dir = frame['root'], frame['along']
    out = np.full((len(bm.verts), 2), (-1.0, 0.0), np.float32)
    for i, v in enumerate(bm.verts):
        if v[layer] > 0:
            off = v.co - root
            off -= along_dir * off.dot(along_dir)
            out[i] = (v[layer] - 1, off.x / off.length if off.length > 1e-6 else 0.0)
    return out


NEAR = 0.05      # whatever is closer than this to the surface does not hide it: a crease, a toe
JITTER = [(0, 0), (1, 0), (-1, 0), (0, 1), (0, -1)]


def visibility(bm, on_tail):
    """
    For every point and picture: how much of it that picture's camera sees (0..1), the body
    hiding the rest. Five slightly spread rays per camera make the edge of a shadowed area soft.
    Something right next to the surface does not count: in a crease above a paw the toes would
    otherwise hide fur that is plainly visible in the picture.
    The tail hides nothing: it moves, and the fur behind it must be painted anyway.
    """
    bm.verts.ensure_lookup_table()
    verts = [v.co.copy() for v in bm.verts]
    polys = [[v.index for v in f.verts] for f in bm.faces if not any(on_tail[v.index] for v in f.verts)]
    bvh = BVHTree.FromPolygons(verts, polys)
    rays = {}
    for name, d in TOWARDS.items():
        d = Vector(d)
        a = d.orthogonal().normalized()
        b = d.cross(a)
        rays[name] = [(d + a * x * 0.06 + b * y * 0.06).normalized() for x, y in JITTER]
    vis = np.ones((len(verts), len(VIEWS)), np.float32)
    for i, v in enumerate(bm.verts):
        if on_tail[i]:
            continue
        for k, name in enumerate(VIEWS):
            if v.normal.dot(rays[name][0]) < -0.05:
                continue                    # facing away: this picture gives it no weight anyway
            hidden = 0
            for d in rays[name]:
                start = v.co + v.normal * 0.004
                travelled = 0.0
                while True:
                    hit, _, _, dist = bvh.ray_cast(start, d, 10.0)
                    if hit is None:
                        break
                    travelled += dist
                    if travelled > NEAR:
                        hidden += 1
                        break
                    start = hit + d * 0.002
                    travelled += 0.002
            vis[i, k] = 1 - hidden / len(rays[name])
    return vis


def spread(colour, sure, edges, rounds=400):
    """Fill what no picture sees: every unsure point takes the average of its neighbours until it settles,
    while the points the pictures do see hold their colour."""
    out = colour.copy()
    hold = sure > 0.5
    a, b = edges[:, 0], edges[:, 1]
    deg = np.bincount(np.concatenate([a, b]), minlength=len(out)).astype(np.float32)[:, None]
    for _ in range(rounds):
        acc = np.zeros_like(out)
        np.add.at(acc, a, out[b])
        np.add.at(acc, b, out[a])
        out = np.where(hold[:, None], colour, acc / np.maximum(deg, 1))
    return out


def unwrap(ob):
    """
    UV islands for the atlas. Smart UV only decides where the islands are: it lays each one
    out by projecting it flat, and where the surface curls (under the belly, round the paws)
    an island then lies over itself and two parts of the cat share the same pixels. So each
    island is unfolded again properly, scaled to an even texel size and packed. The bake fills
    the gaps between islands with the colour of their edges, so the borders do not show.
    Returns how many faces still overlap.
    """
    if not ob.data.uv_layers:
        ob.data.uv_layers.new(name='UVMap')
    common.only(ob)
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(66), island_margin=0.006, area_weight=0.0, correct_aspect=True, scale_to_bounds=False)
    bpy.ops.uv.seams_from_islands()
    bpy.ops.mesh.select_mode(type='FACE')
    bpy.context.scene.tool_settings.use_uv_select_sync = True
    overlap = 0
    for attempt in range(4):
        bpy.ops.mesh.select_all(action='SELECT')
        # (of Blender's ways to unfold, this one leaves the fewest folds on this mesh)
        bpy.ops.uv.unwrap(method='MINIMUM_STRETCH', margin=0.006)
        bpy.ops.mesh.select_all(action='DESELECT')
        bpy.ops.uv.select_overlap()
        bpy.ops.object.mode_set(mode='OBJECT')
        overlap = sum(1 for p in ob.data.polygons if p.select)
        bpy.ops.object.mode_set(mode='EDIT')
        if not overlap or attempt == 3:
            break
        # a few small folds are left inside islands: cut a patch round each into an island of its own
        bpy.ops.mesh.select_more()
        bpy.ops.mesh.select_more()
        bpy.ops.mesh.region_to_loop()
        bpy.ops.mesh.mark_seam(clear=False)
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.average_islands_scale()
    bpy.ops.uv.pack_islands(margin=0.006, rotate=True)
    bpy.ops.object.mode_set(mode='OBJECT')
    for p in ob.data.polygons:
        p.select = False
    return overlap


def bake_maps(ob, size, sources):
    """Bake each source (a function adding shader nodes that give a colour) into a float image,
    by UV. Returns {name: (size, size, 3) array, row 0 at the top}. The margin repeats each
    island's edge outwards."""
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    scene.cycles.device = 'CPU'
    scene.cycles.samples = 1
    scene.render.bake.target = 'IMAGE_TEXTURES'
    scene.render.bake.margin = 16
    scene.render.bake.margin_type = 'EXTEND'
    mat = bpy.data.materials.new('bake')
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new('ShaderNodeOutputMaterial')
    emit = nt.nodes.new('ShaderNodeEmission')
    nt.links.new(emit.outputs['Emission'], out.inputs['Surface'])
    tex = nt.nodes.new('ShaderNodeTexImage')
    nt.nodes.active = tex
    ob.data.materials.clear()
    ob.data.materials.append(mat)
    common.only(ob)
    result = {}
    for name, make in sources.items():
        img = bpy.data.images.new(f'bake-{name}', size, size, alpha=False, float_buffer=True)
        img.colorspace_settings.name = 'Non-Color'
        tex.image = img
        nt.links.new(make(nt), emit.inputs['Color'])
        bpy.ops.object.bake(type='EMIT')
        px = np.empty(size * size * 4, np.float32)
        img.pixels.foreach_get(px)
        result[name] = px.reshape(size, size, 4)[::-1, :, :3].copy()
    return result


def geometry(socket, scale, offset):
    """A node source: Geometry's position or normal, squeezed into 0..1 (bakes clip negative colours)."""
    def make(nt):
        g = nt.nodes.new('ShaderNodeNewGeometry')
        mad = nt.nodes.new('ShaderNodeVectorMath')
        mad.operation = 'MULTIPLY_ADD'
        mad.inputs[1].default_value = (scale,) * 3
        mad.inputs[2].default_value = (offset,) * 3
        nt.links.new(g.outputs[socket], mad.inputs[0])
        return mad.outputs['Vector']
    return make


def attribute(name):
    def make(nt):
        a = nt.nodes.new('ShaderNodeAttribute')
        a.attribute_type = 'GEOMETRY'
        a.attribute_name = name
        return a.outputs['Vector']
    return make


def set_attribute(ob, name, values):
    """A per-point attribute of three floats (values in 0..1: a bake clips the rest)."""
    if name in ob.data.attributes:
        ob.data.attributes.remove(ob.data.attributes[name])
    attr = ob.data.attributes.new(name, 'FLOAT_VECTOR', 'POINT')
    attr.data.foreach_set('vector', np.ascontiguousarray(values, np.float32).ravel())


POS_SCALE, POS_OFFSET = 0.2, 0.5      # positions within ±2.5 of the origin fit into 0..1


def paint(ob, m, marks, size=2048):
    """Bake the atlas for `ob` (the repaired cat). Returns the atlas (size, size, 3), row 0 at the top, and a report."""
    pics = Pictures(marks)
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    bm.verts.ensure_lookup_table()
    bm.normal_update()
    tail = tail_coords(bm, m)
    on_tail = tail[:, 0] >= 0
    if not on_tail.any():
        raise RuntimeError('no tail points marked')
    vis = visibility(bm, on_tail)
    co = to_game(np.array([v.co for v in bm.verts], np.float32))
    nr = to_game(np.array([v.normal for v in bm.verts], np.float32))
    edges = np.array([[e.verts[0].index, e.verts[1].index] for e in bm.edges], np.int64)
    bm.free()

    # the colour each point would get, and the fill for what the pictures do not see
    join = float(ob.get('tail_join', 0.0))
    col, seen, _ = pics.colour(co, nr, vis)
    # the tail's own paint takes over from the body's just past where it grows out of the rump
    k = sstep(join - 0.01, join + 0.1, tail[on_tail, 0])[:, None]
    col[on_tail] = col[on_tail] * (1 - k) + pics.tail_colour(tail[on_tail, 0], tail[on_tail, 1]) * k
    seen[on_tail] = np.maximum(seen[on_tail], k[:, 0])
    fill = spread(col, (seen > 0.15).astype(np.float32), edges)

    overlap = unwrap(ob)
    set_attribute(ob, 'paint_vis_a', vis[:, :3])
    set_attribute(ob, 'paint_vis_b', np.stack([vis[:, 3], vis[:, 4], np.zeros(len(vis))], axis=1))
    set_attribute(ob, 'paint_tail', np.stack([np.clip(tail[:, 0], 0, 1), tail[:, 1] * 0.5 + 0.5, on_tail.astype(np.float32)], axis=1))
    set_attribute(ob, 'paint_fill', np.clip(fill, 0, 1))
    maps = bake_maps(ob, size, {
        'pos': geometry('Position', POS_SCALE, POS_OFFSET),
        'nrm': geometry('Normal', 0.5, 0.5),
        'vis_a': attribute('paint_vis_a'),
        'vis_b': attribute('paint_vis_b'),
        'tail': attribute('paint_tail'),
        'fill': attribute('paint_fill'),
    })
    for name in ('paint_vis_a', 'paint_vis_b', 'paint_tail', 'paint_fill'):
        ob.data.attributes.remove(ob.data.attributes[name])

    # every texel, as the shader would paint it, with visibility and the fill
    flat = lambda a: a.reshape(-1, 3)
    p = to_game((flat(maps['pos']) - POS_OFFSET) / POS_SCALE)
    n = to_game(flat(maps['nrm']) * 2 - 1)
    n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-6)
    v = np.concatenate([flat(maps['vis_a']), flat(maps['vis_b'])[:, :2]], axis=1)
    atlas, seen, w = pics.colour(p, n, np.clip(v, 0, 1))
    fill = flat(maps['fill']) * pics.grain(p, n)
    atlas = fill + (atlas - fill) * sstep(0.04, 0.2, seen)[:, None]
    t = flat(maps['tail'])
    tail_px = t[:, 2] > 0.5
    k = sstep(join - 0.01, join + 0.1, t[tail_px, 0])[:, None]
    atlas[tail_px] = atlas[tail_px] * (1 - k) + pics.tail_colour(t[tail_px, 0], t[tail_px, 1] * 2 - 1) * k
    soles = os.path.exists(SOLE)
    if soles:
        atlas = Soles(co, nr, marks).over(atlas, p, n)
    used = flat(maps['pos']).any(axis=1)
    report = {'overlapping faces': overlap, 'atlas used': f'{used.mean():.0%}', 'hidden from a picture': f'{(vis < 0.5).mean():.1%} of point-views',
              'filled in': f'{(seen[used] < 0.04).mean():.1%} of the atlas', 'soles': 'from tex-sole.webp' if soles else 'filled in (no paw-sole.png)'}
    # which picture paints each texel: front red, sides green, back blue, top yellow, the fill grey
    hue = np.array([[1, 0.15, 0.1], [0.15, 0.3, 1], [0.1, 0.85, 0.2], [0.1, 0.85, 0.2], [1, 0.9, 0.1]], np.float32)
    who = (w / np.maximum(w.sum(axis=1, keepdims=True), 1e-6)) @ hue
    who = 0.5 + (who - 0.5) * sstep(0.04, 0.2, seen)[:, None]
    who[tail_px] = (0.9, 0.5, 1.0)
    return np.clip(atlas, 0, 1).reshape(size, size, 3), report, who.reshape(size, size, 3)


def game_info(marks, tail_m, join):
    """
    What the game needs besides the mesh and the atlas (public/models/cat.json, game space):
    where the tail grows, the body landmarks the skeleton is placed by, and where the eyes are.
    The game draws the eyes itself (they move and blink) at their place in the front picture,
    with lids the colour of the fur just outside each eye.
    """
    pics = Pictures(marks)
    V = json.load(open(INFO))['views']['front']
    eyes = V.get('eyes') or [{'u': 0.47, 'v': 0.4, 'rx': 0.036, 'ry': 0.031}, {'u': 0.6, 'v': 0.4, 'rx': 0.036, 'ry': 0.031}]
    out_eyes = []
    for e, side in zip(eyes, (1, -1)):
        # drawn a little larger than the painted ones so nothing of those peeks out
        u, v, rx, ry = e['u'], e['v'], e['rx'] * 1.1, e['ry'] * 1.08
        spots = [(u, v - 1.5 * ry), (u, v + 1.5 * ry), (u + side * 1.45 * rx, v + 0.15 * ry), (u - side * 1.45 * rx, v)]
        lids = sample(pics.img['front'], np.array([s[0] for s in spots]), np.array([s[1] for s in spots]))
        out_eyes.append({'u': u, 'v': v, 'rx': rx, 'ry': ry, 'lids': [[round(float(c), 4) for c in col] for col in lids]})
    frame = tail_frame(tail_m)
    g = lambda vec: [round(vec.x, 5), round(vec.z, 5), round(-vec.y, 5)]
    r = lambda x: round(float(x), 5)
    return {
        'height': r(marks['H']),
        'body': {'zf': r(marks['zf']), 'zh': r(marks['zh']), 'zButt': r(marks['zButt'])},
        # join: how far along the tail it grows out of the rump (the skin blends from the hips to the tail there)
        'tail': {'root': g(frame['root']), 'up': TAIL_UP, 'length': r(frame['length']), 'radius': r(frame['radius']), 'join': r(join)},
        'front': {'u': r(pics.F[0]), 'scale': r(pics.F[1]), 'v1': r(pics.F[2]), 'cx': r(pics.cx)},
        'face': [r(c) for c in pics.face],
        'eyes': out_eyes,
    }


def export(ob, path, arm, extra=()):
    """
    The cat for the game: the mesh (positions, normals, the atlas UVs, the tail mark as _tail:
    1 + distance along the tail, 0 on the body), its skeleton and skin weights, and every clip
    as a glTF animation of its own. `extra`: more meshes on the same skeleton (the light copy).
    """
    meshes = [ob, *extra]
    for m in meshes:
        m.data.materials.clear()
        if 'tail' in m.data.attributes:
            m.data.attributes['tail'].name = '_tail'
    for o in bpy.context.scene.objects:
        o.select_set(o in meshes or o is arm)
    bpy.context.view_layer.objects.active = arm
    os.makedirs(os.path.dirname(path), exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=path, export_format='GLB', use_selection=True, export_yup=True, export_apply=False,
        export_materials='NONE', export_normals=True, export_texcoords=True, export_attributes=True,
        export_vertex_color='NONE', export_morph=False,
        export_skins=True, export_def_bones=False,
        export_animations=True, export_animation_mode='ACTIONS', export_anim_slide_to_zero=True,
    )
    for m in meshes:
        if '_tail' in m.data.attributes:
            m.data.attributes['_tail'].name = 'tail'


def save_png(atlas, path):
    """Write the atlas as a PNG with the values exactly as computed."""
    size = atlas.shape[0]
    img = bpy.data.images.new('atlas', size, size, alpha=False)
    img.colorspace_settings.name = 'Non-Color'
    rgba = np.concatenate([atlas[::-1], np.ones((size, size, 1), np.float32)], axis=2)
    img.pixels.foreach_set(rgba.astype(np.float32).ravel())
    img.filepath_raw = path
    img.file_format = 'PNG'
    os.makedirs(os.path.dirname(path), exist_ok=True)
    img.save()


def textured(path):
    """A material showing the atlas as it looks in the game: its colours as they are, lit softly."""
    mat = bpy.data.materials.new('painted')
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = next(n for n in nt.nodes if n.bl_idname == 'ShaderNodeBsdfPrincipled')
    bsdf.inputs['Roughness'].default_value = 0.9
    tex = nt.nodes.new('ShaderNodeTexImage')
    tex.image = bpy.data.images.load(path, check_existing=False)
    tex.image.colorspace_settings.name = 'sRGB'
    nt.links.new(tex.outputs['Color'], bsdf.inputs['Base Color'])
    return mat
