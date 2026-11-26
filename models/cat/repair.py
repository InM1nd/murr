# Repairs of the generated cat mesh, one function per defect (the list is in issue #74).
# Each takes a bmesh and changes it in place; build.py decides the order.
#
# Everything is measured from the cat itself (its height, where its paws stand), not
# from fixed coordinates, so a different generated cat of the same build would also work.
# Blender axes: up is +Z, the nose points along -Y, the cat's left is +X.

import math

import bmesh
from mathutils import Vector
from mathutils.kdtree import KDTree


def smoothstep(a, b, v):
    t = max(0.0, min(1.0, (v - a) / (b - a)))
    return t * t * (3 - 2 * t)


def measure(bm):
    """Landmarks of the cat: height, the front and hind paws, where the rump and the tail stub begin."""
    H = max(v.co.z for v in bm.verts)
    paws = sorted(v.co.y for v in bm.verts if v.co.z < H * 0.06)
    gap, split = 0.0, 0.0
    for a, b in zip(paws, paws[1:]):
        if b - a > gap:
            gap, split = b - a, (a + b) / 2
    front = [y for y in paws if y < split]
    hind = [y for y in paws if y >= split]
    y_front = sum(front) / len(front)
    y_hind = sum(hind) / len(hind)
    # walk from the back end forward in slices: the stub is thin, then the rump is suddenly tall
    y_max, y_min = max(v.co.y for v in bm.verts), min(v.co.y for v in bm.verts)
    SL = 48
    lo, hi = [1e9] * SL, [-1e9] * SL
    for v in bm.verts:
        s = min(SL - 1, int((y_max - v.co.y) / (y_max - y_min) * SL))
        lo[s] = min(lo[s], v.co.z); hi[s] = max(hi[s], v.co.z)
    y_of = lambda s: y_max - s / SL * (y_max - y_min)
    y_stub = next((y_of(s) for s in range(SL) if hi[s] - lo[s] > H * 0.17), y_max)
    y_rump = next((y_of(s) for s in range(SL) if hi[s] - lo[s] > H * 0.42), y_max)
    return {'H': H, 'y_front': y_front, 'y_hind': y_hind, 'y_stub': y_stub, 'y_rump': y_rump, 'y_nose': y_min}


def relax(weights, rounds, factor=0.5):
    """Pull each vertex towards the middle of its neighbours, by its weight (0 = stays put)."""
    for _ in range(rounds):
        moved = []
        for v, w in weights.items():
            if w <= 0 or not v.link_edges:
                continue
            avg = Vector()
            for e in v.link_edges:
                avg += e.other_vert(v).co
            moved.append((v, v.co.lerp(avg / len(v.link_edges), factor * w)))
        for v, co in moved:
            v.co = co


def centre(bm):
    """Put the cat's midline on x = 0 (taken from the tip of the nose)."""
    H = max(v.co.z for v in bm.verts)
    head = sorted((v for v in bm.verts if v.co.z > H * 0.5), key=lambda v: v.co.y)[:30]
    x0 = sum(v.co.x for v in head) / len(head)
    for v in bm.verts:
        v.co.x -= x0
    return x0


def remove_whiskers(bm, m):
    """
    The whiskers were sculpted as thin wires standing off the cheeks. A wire is easy to
    recognise: right behind each of its points there is another surface facing the other
    way. Cut the wires out, close the holes they leave in the cheeks and smooth the patches.
    """
    H, y_front = m['H'], m['y_front']
    bm.normal_update()
    zone = [v for v in bm.verts if H * 0.47 < v.co.z < H * 0.69 and v.co.y < y_front + 0.08]
    tree = KDTree(len(zone))
    for i, v in enumerate(zone):
        tree.insert(v.co, i)
    tree.balance()
    thin = set()
    for v in zone:
        for co, i, d in tree.find_range(v.co, 0.045):
            other = zone[i]
            if other is not v and v.normal.dot(other.normal) < -0.35 and (other.co - v.co).dot(v.normal) < -0.003:
                thin.add(v)
                break
    in_zone = set(zone)
    for _ in range(2):          # take the rim of each wire too
        thin |= {e.other_vert(v) for v in thin for e in v.link_edges if e.other_vert(v) in in_zone}
    doomed = {f for v in thin for f in v.link_faces}
    rim = {v for f in doomed for v in f.verts} - thin
    bmesh.ops.delete(bm, geom=list(doomed), context='FACES')
    open_edges = [e for e in bm.edges if e.is_boundary]
    made = bmesh.ops.holes_fill(bm, edges=open_edges, sides=0)['faces']
    tri = bmesh.ops.triangulate(bm, faces=made)['faces']
    bmesh.ops.beautify_fill(bm, faces=tri, edges=list({e for f in tri for e in f.edges}))
    # the patches are flat lids: let them and their surroundings settle into the cheek
    patch = {v for v in rim if v.is_valid}
    for _ in range(3):
        patch |= {e.other_vert(v) for v in patch for e in v.link_edges}
    relax({v: 1.0 for v in patch}, 8)
    return len(thin), len(made)


def mirror(ob, keep_left=True):
    """Make the two halves the same: cut the cat down the middle and mirror one half onto the other."""
    import bpy
    mod = ob.modifiers.new('mirror', 'MIRROR')
    mod.use_axis = (True, False, False)
    mod.use_bisect_axis = (True, False, False)
    mod.use_bisect_flip_axis = (not keep_left, False, False)
    mod.use_clip = True
    mod.use_mirror_merge = True
    mod.merge_threshold = 0.004
    bpy.ops.object.modifier_apply(modifier=mod.name)


def smooth_seam(bm, m):
    """Mirroring leaves small pimples where the halves were joined. Smooth that line along the back (the face keeps its nose and mouth)."""
    y_front = m['y_front']
    # in a few places the halves did not join and a slit is left on the midline: sew those up first
    bmesh.ops.remove_doubles(bm, verts=[v for v in bm.verts if abs(v.co.x) < 0.008], dist=0.008)
    slits = [e for e in bm.edges if e.is_boundary]
    if slits:
        bmesh.ops.triangulate(bm, faces=bmesh.ops.holes_fill(bm, edges=slits, sides=0)['faces'])
    weights = {}
    for v in bm.verts:
        w = (1 - smoothstep(0.02, 0.07, abs(v.co.x))) * smoothstep(y_front - 0.1, y_front + 0.08, v.co.y)
        if w > 0:
            weights[v] = w
    relax(weights, 8)
    for v in weights:
        if abs(v.co.x) < 0.002:
            v.co.x = 0
    return len(weights)


def smooth_forehead(bm, m):
    """The generator raised the painted stripes into ridges on the forehead. Iron them out."""
    H = m['H']
    bm.normal_update()
    look = Vector((0, -0.6, 0.8))
    weights = {}
    for v in bm.verts:
        w = (smoothstep(H * 0.745, H * 0.775, v.co.z) * (1 - smoothstep(H * 0.9, H * 0.94, v.co.z))
             * (1 - smoothstep(0.34, 0.44, abs(v.co.x))) * smoothstep(0.1, 0.35, v.normal.dot(look)))
        if w > 0:
            weights[v] = w
    relax(weights, 30)
    return len(weights)


def smooth_eye_rims(bm, m):
    """The eyeballs sit in ragged sockets. Even out the rims; the balls themselves stay."""
    H, y_front = m['H'], m['y_front']
    weights = {}
    for v in bm.verts:
        ax = abs(v.co.x)
        w = (smoothstep(0.04, 0.09, ax) * (1 - smoothstep(0.44, 0.5, ax))
             * smoothstep(H * 0.615, H * 0.645, v.co.z) * (1 - smoothstep(H * 0.785, H * 0.81, v.co.z))
             * smoothstep(y_front - 0.04, y_front - 0.1, v.co.y))
        if w > 0:
            weights[v] = w
    relax(weights, 9)
    return len(weights)


def soften_neck(bm, m):
    """
    Round the neck there is a hard, ragged crease, with a ridge at the back like a collar.
    The crease is tilted: low under the chin, high at the back of the head. Soften a band
    that follows it all the way round.
    """
    H, y_front = m['H'], m['y_front']
    weights = {}
    for v in bm.verts:
        crease = min(H * 0.57, max(H * 0.455, H * 0.455 + 0.39 * (v.co.y - (y_front - 0.12))))
        w = 1 - smoothstep(H * 0.03, H * 0.075, abs(v.co.z - crease))
        if w > 0:
            weights[v] = w
    relax(weights, 24)
    return len(weights)


def sculpt_chin(bm, m, drop=0.2):
    """
    Right under the mouth the head is cut off by one flat slope running back to the neck.
    Find that slope and swell it into a rounded jaw: straight down from the mouth at
    first, then tucking in towards the neck. The neck crease stays where it is.
    """
    H, y_front = m['H'], m['y_front']
    bm.normal_update()
    slope = {v for v in bm.verts if H * 0.45 < v.co.z < H * 0.562 and v.co.y < y_front + 0.02 and v.normal.z < -0.15 and v.link_edges}
    # distance of every point of the slope from the neck crease, along the surface
    dist = {}
    queue = []
    for v in slope:
        for e in v.link_edges:
            o = e.other_vert(v)
            if o not in slope and (o.co.z < H * 0.5 or o.co.y > y_front - 0.02):
                d = (o.co - v.co).length * 0.5
                if d < dist.get(v, 1e9):
                    dist[v] = d
                    queue.append(v)
    while queue:
        nxt = []
        for v in queue:
            for e in v.link_edges:
                o = e.other_vert(v)
                if o in slope and dist[v] + e.calc_length() < dist.get(o, 1e9) - 1e-5:
                    dist[o] = dist[v] + e.calc_length()
                    nxt.append(o)
        queue = nxt
    # where the face is right where the slope begins, across the face: the jaw continues down
    # from there. (Measured any higher, on the muzzle, the jaw starts with a ledge from cheek to cheek.)
    NB, XW = 48, 0.9
    cell = lambda x: max(0, min(NB - 1, int((x + XW) / (2 * XW) * NB)))
    front = [1e9] * NB
    for v in bm.verts:
        if H * 0.534 < v.co.z < H * 0.556:
            front[cell(v.co.x)] = min(front[cell(v.co.x)], v.co.y)
    for _ in range(3):
        f2 = front[:]
        for b in range(1, NB - 1):
            if f2[b] < 1e8 and f2[b - 1] < 1e8 and f2[b + 1] < 1e8:
                front[b] = (f2[b - 1] + 2 * f2[b] + f2[b + 1]) / 4
    z_top, z_bot = H * 0.54, H * 0.458
    for v in slope:
        f = front[cell(v.co.x)]
        if f > 1e8:
            continue
        t = max(0.0, min(1.0, (z_top - v.co.z) / (z_top - z_bot)))
        target = f + drop * t ** 2.2
        # full under the muzzle, fading out across the cheeks: a jaw, not a shelf from ear to ear
        k = smoothstep(0, 0.04, dist.get(v, 1e9)) * (1 - smoothstep(0.24, 0.6, abs(v.co.x)))
        if target < v.co.y:
            v.co.y += (target - v.co.y) * k
    soft = set(slope)
    for _ in range(2):
        soft |= {e.other_vert(v) for v in soft for e in v.link_edges if e.other_vert(v).co.z < H * 0.575}
    # the push leaves an edge along the bottom of the new jaw and a kink where it starts: round both off
    relax({v: 1 - smoothstep(H * 0.55, H * 0.575, v.co.z) for v in soft}, 12)
    return len(slope)


def remove_stub(bm, m):
    """The tail came out as a stub hanging off the rump. Let that patch of skin relax into a smooth, rounded rump."""
    H, y_stub = m['H'], m['y_stub']
    core = [v for v in bm.verts if v.co.y > y_stub + 0.05]
    cx = sum(v.co.x for v in core) / len(core)
    cz = sum(v.co.z for v in core) / len(core)
    patch = [v for v in bm.verts if v.co.y > y_stub - 0.08 and math.hypot(v.co.x - cx, v.co.z - cz) < H * 0.13 and v.link_edges]
    for v in patch:
        v.co.y = min(v.co.y, y_stub)
    for _ in range(240):         # a membrane: every point the average of its neighbours
        for v in patch:
            avg = Vector()
            for e in v.link_edges:
                avg += e.other_vert(v).co
            v.co = avg / len(v.link_edges)
    mx = sum(v.co.x for v in patch) / len(patch)
    mz = sum(v.co.z for v in patch) / len(patch)
    reach = max(math.hypot(v.co.x - mx, v.co.z - mz) for v in patch)
    for v in patch:              # a membrane is flat; a rump is round
        q = math.hypot(v.co.x - mx, v.co.z - mz) / reach
        v.co.y += reach * 0.22 * max(0.0, 1 - q * q)
    return len(patch)


def smooth_rump(bm, m, rounds=40):
    """
    Under the tail the rump keeps a pointed lobe hanging between the hind legs (where the stub
    hung): from behind it reads as a heart, from the side as a bump. Tuck it in, then smooth the
    whole back end the way a sculptor's smooth brush does, but without shrinking it: each round
    pulls the points towards their neighbours' middle and then pushes them a little back out
    (Taubin smoothing), so lumps and points melt while the overall volume stays.
    """
    H, y_hind = m['H'], m['y_hind']
    # First tuck the lobe in. Low down on the midline the rump reached 11 cm further back than
    # the thighs beside it; a rump is the other way round: round at the top, arching in between
    # the legs. So the lower middle moves forward, most at the bottom, not at all on the thighs.
    for v in bm.verts:
        if v.co.y > y_hind:
            low = 1 - smoothstep(H * 0.2, H * 0.36, v.co.z)
            middle = 1 - smoothstep(0.06, 0.2, abs(v.co.x))
            behind = smoothstep(y_hind, y_hind + 0.2, v.co.y)
            v.co.y -= 0.13 * low * middle * behind
    weights = {}
    for v in bm.verts:
        w = (smoothstep(y_hind - 0.12, y_hind + 0.12, v.co.y) * smoothstep(H * 0.08, H * 0.16, v.co.z)
             * (1 - smoothstep(H * 0.5, H * 0.6, v.co.z)))
        if w > 0:
            weights[v] = w
    for _ in range(rounds):
        relax(weights, 1, 0.5)
        relax(weights, 1, -0.53)
    # Where the tucked-in middle meets the underside between the thighs it leaves a small dent
    # with a pinch in it. Plain smoothing fills a dent (it flattens hollows as well as bumps),
    # so a few strong rounds just there.
    crotch = {}
    for v in bm.verts:
        w = ((1 - smoothstep(0.1, 0.2, abs(v.co.x))) * smoothstep(y_hind - 0.05, y_hind + 0.1, v.co.y)
             * smoothstep(H * 0.05, H * 0.11, v.co.z) * (1 - smoothstep(H * 0.27, H * 0.34, v.co.z)))
        if w > 0:
            crotch[v] = w
    relax(crotch, 45)
    return len(weights)


TAIL_UP = 0.6          # the tail is modelled pointing back and this far (radians) above level, as the game expects


def tail_frame(m):
    """
    Where the tail grows from (Blender space), which way it points, how long and thick it is.
    The root is sunk well inside the rump, so the tail grows out of the body as a thick base
    rather than sitting on it, and bends from inside, as a real tail does.
    """
    H = m['H']
    along = Vector((0, math.cos(TAIL_UP), math.sin(TAIL_UP)))
    sink = H * 0.07
    return {'root': Vector((0, m['y_rump'], H * 0.47)) - along * sink, 'along': along,
            'length': H * 0.5 + sink, 'radius': H * 0.08}


S_CAP = 0.86          # where the tail's rounded tip begins (fraction of its length)


def tail_radius(s, r_base):
    """The tail's thickness along it (s = 0 at the root, 1 at the tip): a little thinner in the
    middle, plumper towards the tip; the base widens where it meets the rump."""
    flare = 0.12 * (1 - smoothstep(0.1, 0.35, s))
    if s <= S_CAP:
        return r_base * (1 + flare - 0.1 * smoothstep(0, 0.45, s) + 0.14 * smoothstep(0.55, S_CAP, s))
    r_cap = tail_radius(S_CAP, r_base)
    return r_cap * math.cos(math.asin(min(1.0, (s - S_CAP) / (1 - S_CAP))))


def add_tail(bm, m, segments=32, rings=60):
    """
    A real tail, as in the drawn cat: thick and plush, a little thinner in the middle, with a
    plump rounded tip, growing out of the top of the rump. A closed tube: its root, sunk into
    the body, is capped, so the body and the tail can be joined into one surface (join_tail).
    """
    frame = tail_frame(m)
    root, along, length, r_base = frame['root'], frame['along'], frame['length'], frame['radius']
    up = Vector((0, -math.sin(TAIL_UP), math.cos(TAIL_UP)))
    side = Vector((1, 0, 0))
    cap = 5
    profile = [(j / (rings - 1) * S_CAP, tail_radius(j / (rings - 1) * S_CAP, r_base)) for j in range(rings)]
    r_cap = profile[-1][1]
    for k in range(1, cap + 1):
        a = k / (cap + 1) * math.pi / 2
        profile.append((S_CAP + (1 - S_CAP) * math.sin(a), r_cap * math.cos(a)))
    layer = bm.verts.layers.float.new('tail')        # 0 on the body, 1 + distance along the tail on the tail
    loops = []
    for s, r in profile:
        ring = []
        for k in range(segments):
            a = k / segments * math.tau
            v = bm.verts.new(root + along * (length * s) + (side * math.sin(a) + up * math.cos(a)) * r)
            v[layer] = 1 + s
            ring.append(v)
        loops.append(ring)
    tip = bm.verts.new(root + along * length)
    tip[layer] = 2
    for a, b in zip(loops, loops[1:]):
        for k in range(segments):
            k2 = (k + 1) % segments
            bm.faces.new((a[k], a[k2], b[k2], b[k]))
    for k in range(segments):
        bm.faces.new((loops[-1][k], loops[-1][(k + 1) % segments], tip))
    base = bm.verts.new(root)
    base[layer] = 1
    for k in range(segments):
        bm.faces.new((loops[0][(k + 1) % segments], loops[0][k], base))
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    return len(profile) * segments + 2


def join_tail(ob, m):
    """
    Grow the tail out of the rump: the tube and the body joined into one surface (a boolean
    union), instead of a tube stuck into the rump with a hard line where the two cross.
    The caller makes `ob` the active object.
    """
    import bpy
    me = bpy.data.meshes.new('tail')
    bm = bmesh.new()
    add_tail(bm, m)
    bm.to_mesh(me)
    bm.free()
    tail = bpy.data.objects.new('tail', me)
    bpy.context.scene.collection.objects.link(tail)
    mod = ob.modifiers.new('tail', 'BOOLEAN')
    mod.operation = 'UNION'
    mod.solver = 'EXACT'
    mod.object = tail
    bpy.ops.object.modifier_apply(modifier=mod.name)
    bpy.data.objects.remove(tail)
    bpy.data.meshes.remove(me)


def shape_tail_root(bm, m, reach=0.14, rounds=30):
    """
    After the join: mark which points are tail (the layer `tail`: 1 + distance along it, 0 on the
    body) and round off the crease where the tail meets the rump into a soft fillet, as fur
    would fill it. Returns how far along the tail the join lies (the game blends the skin there).
    """
    frame = tail_frame(m)
    root, along, length, r_base = frame['root'], frame['along'], frame['length'], frame['radius']
    if 'tail' in bm.verts.layers.float:
        bm.verts.layers.float.remove(bm.verts.layers.float['tail'])
    layer = bm.verts.layers.float.new('tail')
    on_tail = set()
    for v in bm.verts:
        off = v.co - root
        s = off.dot(along) / length
        if 0 < s <= 1.001 and (off - along * (s * length)).length < tail_radius(min(s, 1.0), r_base) * 1.03 + 0.003:
            v[layer] = 1 + s
            on_tail.add(v)
    seam = [v for v in on_tail if any(e.other_vert(v) not in on_tail for e in v.link_edges)]
    join = sum(v[layer] - 1 for v in seam) / max(1, len(seam))
    tree = KDTree(len(seam))
    for i, v in enumerate(seam):
        tree.insert(v.co, i)
    tree.balance()
    weights = {}
    for v in bm.verts:
        _, _, d = tree.find(v.co)
        w = 1 - smoothstep(0.015, reach, d)
        if w > 0:
            weights[v] = w
    relax(weights, rounds)
    return join
