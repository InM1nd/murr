# The cat's poses and the motions made of them (issue #66, A.4): the tables clips.py keys onto
# the skeleton of rig.py. Motions whose paws must stay put on the floor (the run, getting up and
# lying down) are in moves.py, worked out with the leg rules of kinematics.py.
#
# A pose is a table, as the game's poses always were (src/cat/poses.ts): for each bone, how
# far it turns about x, y, z (radians, applied in that order, in the bone's own frame), plus
# how far the whole body sinks (y) and shifts back or forth (z). Because every bone rests
# upright with the game's axes (see rig.py), the numbers mean exactly what they meant there:
#   x+ = nose / foot swings back and down,  y+ = turns towards the cat's left,
#   z+ = leans to the cat's right.
# The tail is given as a shape: for points along it, root to tip, how many degrees above
# level it points and how far it swings round from straight back towards the cat's left.
#
# Still clips hold one pose (the game breathes, sways the tail and turns the head on top);
# cycles are keyed on every frame from a function of the phase; one-shots run once.

import math

from mathutils import Quaternion, Vector

from rig import TAIL_BONES

TAIL_REST = 0.6   # the tail is modelled pointing back and this far above level (repair.TAIL_UP)

LEGS = ['fl', 'fr', 'hl', 'hr']


def euler(x, y, z):
    """Turns about x, then y, then z in the bone's own frame (three.js order 'XYZ')."""
    return Quaternion((1, 0, 0), x) @ Quaternion((0, 1, 0), y) @ Quaternion((0, 0, 1), z)


def tail_shape(body_pitch, points):
    """
    Rotations of the tail bones for a tail shape. `points`: (degrees above level, degrees
    round towards the cat's left), root to tip, any number of them; they are spread over the
    tail's bones. body_pitch: how the pose tips the hips (root x + hips x), so "level" means
    level with the floor. Game axes: up y, nose +z.
    """
    rest = Vector((0, math.sin(TAIL_REST), -math.cos(TAIL_REST)))
    to_body = Quaternion((1, 0, 0), -body_pitch)
    n = len(points)
    out, prev = {}, Quaternion()
    for k in range(TAIL_BONES):
        f = min(n - 1.0, max(0.0, (k + 0.5) / TAIL_BONES * n - 0.5))
        i = min(n - 2, int(f)) if n > 1 else 0
        t = f - i
        up = points[i][0] + (points[min(i + 1, n - 1)][0] - points[i][0]) * t
        rnd = points[i][1] + (points[min(i + 1, n - 1)][1] - points[i][1]) * t
        e, a = math.radians(up), math.radians(rnd)
        d = Vector((math.sin(a) * math.cos(e), math.sin(e), -math.cos(a) * math.cos(e)))
        d.rotate(to_body)
        q = rest.rotation_difference(d)
        out[f'tail{k + 1}'] = prev.inverted() @ q
        prev = q
    return out


# The tables give each half of the back one turn, as the game's old two-bone back had it: hips for
# the back half, chest for the front. The skeleton has two bones in each half (rig.py), so the turn
# is shared between them, half each: the back curves, and the hips (with the hind legs and the
# tail) and the chest (with the front legs and the neck) end up turned exactly as the table says.
SPINE = {'hips': 'loin', 'chest': 'ribs'}


def half(q):
    return Quaternion().slerp(q, 0.5)


def pose(y=0.0, z=0.0, tail=None, **bones):
    """A pose: body offsets, a tail shape (body_pitch, points) and bone turns (x, y, z)."""
    p = {'y': y, 'z': z, 'rot': {}}
    for b, r in bones.items():
        q = euler(*r)
        if b in SPINE:
            p['rot'][SPINE[b]] = p['rot'][b] = half(q)
        else:
            p['rot'][b] = q
    if tail:
        p['rot'].update(tail_shape(*tail))
    return p


def add(base, **turns):
    """`base` with extra turns added to some bones (angles add up, as the game's layers do)."""
    out = {'y': base['y'], 'z': base['z'], 'rot': dict(base['rot'])}
    for b, r in turns.items():
        q = euler(*r)
        for name in ((b, SPINE[b]) if b in SPINE else (b,)):
            out['rot'][name] = out['rot'].get(name, Quaternion()) @ (half(q) if b in SPINE else q)
    return out


# ---------------------------------------------------------------- still poses
# The first six come from the game's tables (src/cat/poses.ts), with its "head" now the neck.

STAND = pose(tail=(0, [(50, 0), (63, 0), (68, 0), (52, 0), (28, 0)]))   # up like a question mark: content

SIT = pose(
    y=-0.25, z=-0.05,
    root=(-0.62, 0, 0), chest=(-0.06, 0, 0), neck=(0.6, 0, 0),
    flU=(0.72, 0, 0), frU=(0.72, 0, 0), flL=(-0.06, 0, 0), frL=(-0.06, 0, 0),
    hlU=(-0.95, 0, -0.14), hrU=(-0.95, 0, 0.14), hlL=(1.5, 0, 0), hrL=(1.5, 0, 0),
    tail=(-0.62, [(-4, 25), (-2, 60), (0, 92), (0, 118), (2, 138)]),      # curled round the left haunch
)

LIE = pose(
    y=-0.43,
    root=(0.02, 0, 0), hips=(0, -0.22, 0), chest=(0.04, 0.2, 0), neck=(0.42, 0.35, 0.16),
    flU=(-1.42, 0, 0.1), frU=(-1.42, 0, -0.1), flL=(0.12, 0, 0), frL=(0.12, 0, 0),
    hlU=(-1.45, 0, -0.2), hrU=(-1.45, 0, 0.2), hlL=(0.25, 0, 0), hrL=(0.25, 0, 0),
    earL=(0, 0, 0.12), earR=(0, 0, -0.12),
    tail=(0.02, [(-26, 18), (-12, 44), (-2, 72), (0, 98), (0, 120)]),
)

# How a leg's angle works out: a leg hangs straight down from its body half, so when the pose
# pitches that half (root x + chest x, or root x + hips x) the leg swings with it, back for a
# nose-down pitch. To point a leg at an angle from straight down (negative = forward), give it
# that angle minus the pitch.

EAT = pose(   # crouched over a bowl on the floor: elbows bent, chest low, head down but still clear of the paws
    y=-0.1,
    root=(0.2, 0, 0), chest=(0.15, 0, 0), neck=(0.45, 0, 0), head=(0.15, 0, 0),
    flU=(-0.95, 0, 0.12), frU=(-0.95, 0, -0.12), flL=(0.6, 0, 0), frL=(0.6, 0, 0), flP=(-0.2, 0, 0), frP=(-0.2, 0, 0),
    hlU=(-0.75, 0, 0), hrU=(-0.75, 0, 0), hlL=(1.0, 0, 0), hrL=(1.0, 0, 0), hlP=(-0.3, 0, 0), hrP=(-0.3, 0, 0),
    tail=(0.25, [(25, 0), (30, 0), (32, 0), (28, 0), (18, 0)]),
)

BOW = pose(   # play bow: chest down on the forearms, rump up, head up looking at you, tail high
    y=-0.2,
    root=(0.5, 0, 0), chest=(0.2, 0, 0), neck=(-1.05, 0, 0), head=(-0.1, 0, 0),
    flU=(-1.65, 0, 0.1), frU=(-1.65, 0, -0.1), flL=(-0.45, 0, 0), frL=(-0.45, 0, 0), flP=(-0.2, 0, 0), frP=(-0.2, 0, 0),
    hlU=(-0.6, 0, 0), hrU=(-0.6, 0, 0), hlL=(0.25, 0, 0), hrL=(0.25, 0, 0),
    earL=(-0.15, 0, 0), earR=(-0.15, 0, 0),
    tail=(0.5, [(65, 0), (80, 0), (85, 0), (78, 0), (60, 0)]),
)

# The arched back: up on straight legs, the middle of the back humped, head low, ears flat, tail
# up and bent over. An angry cat stands side-on to look bigger (the game turns the body: angry
# in LOOKS, cat3dview.ts) and turns its head to whoever it is cross with: the neck turns to its right.
ANGRY = pose(
    y=0.08,                    # as high as the straight legs reach with the back arched (paws on the floor: plant)
    hips=(-0.62, 0, 0), chest=(0.56, 0, 0), neck=(-0.2, -0.6, 0.1), head=(0.1, -0.15, 0),
    earL=(0.5, 0, 0.75), earR=(0.5, 0, -0.75),
    flU=(-0.56, 0, 0.08), frU=(-0.56, 0, -0.08), flL=(-0.05, 0, 0), frL=(-0.05, 0, 0),
    hlU=(0.62, 0, -0.08), hrU=(0.62, 0, 0.08), hlL=(-0.05, 0, 0), hrL=(-0.05, 0, 0),
    tail=(-0.62, [(60, 0), (85, 0), (80, 0), (45, 0), (0, 0)]),
)

# New poses.

SLEEP = pose(   # curled up: both ends of the body swung to its left, nose down on its paws, the tail wrapped round the front
    y=-0.43,
    root=(0.02, 0, 0), hips=(0, -0.45, 0), chest=(0.04, 0.4, 0), neck=(0.6, 0.25, -0.05), head=(0.2, 0.1, -0.1),
    flU=(-1.4, 0, 0.1), frU=(-1.4, 0, -0.1), flL=(0.35, 0, 0), frL=(0.45, 0, 0), flP=(0.3, 0, 0), frP=(0.3, 0, 0),
    hlU=(-1.45, 0, -0.2), hrU=(-1.45, 0, 0.2), hlL=(0.4, 0, 0), hrL=(0.4, 0, 0),
    earL=(0.15, 0, 0.15), earR=(0.15, 0, -0.15),
    tail=(0.02, [(-28, 30), (-12, 75), (-4, 120), (0, 160), (0, 190)]),
)

# The stretch after a nap comes in two halves (the clip, `stretch`, goes through both).
# Unlike the play bow it is long and low, not perky: front legs straight out ahead, the chest
# almost on the floor, the head reaching forward rather than up, the tail out behind.
STRETCH_FRONT = pose(
    y=-0.28,
    root=(0.65, 0, 0), chest=(0.15, 0, 0), neck=(-0.55, 0, 0), head=(-0.1, 0, 0),
    flU=(-2.15, 0, 0.06), frU=(-2.15, 0, -0.06), flL=(0.0, 0, 0), frL=(0.0, 0, 0), flP=(-0.35, 0, 0), frP=(-0.35, 0, 0),
    hlU=(-0.65, 0, 0), hrU=(-0.65, 0, 0), hlL=(0.1, 0, 0), hrL=(0.1, 0, 0),
    earL=(0.35, 0, 0.25), earR=(0.35, 0, -0.25),
    tail=(0.65, [(30, 0), (25, 0), (20, 0), (15, 0), (10, 0)]),
)
# …then the body comes forward over the front paws and one hind leg reaches straight back.
STRETCH_BACK = pose(
    y=-0.06, z=0.15,
    root=(-0.1, 0, 0), chest=(-0.1, 0, 0), neck=(0.15, 0, 0),
    flU=(0.5, 0, 0.04), frU=(0.5, 0, -0.04),
    hrU=(0.3, 0, 0), hrL=(0.05, 0, 0), hlU=(1.55, 0, -0.05), hlL=(-0.4, 0, 0), hlP=(0.8, 0, 0),
    earL=(0.2, 0, 0.15), earR=(0.2, 0, -0.15),
    tail=(-0.12, [(12, 0), (8, 0), (4, 0), (2, 0), (0, 0)]),
)

BEG = pose(   # sits up straight, looks up at you, the left paw raised and dangling
    y=-0.22, z=-0.05,
    root=(-0.72, 0, 0), chest=(-0.06, 0, 0), neck=(0.15, 0, 0), head=(-0.2, 0, 0.08),
    flU=(-0.78, 0, 0.0), flL=(1.0, 0, 0), flP=(0.6, 0, 0), frU=(0.82, 0, 0), frL=(-0.06, 0, 0),
    hlU=(-0.95, 0, -0.14), hrU=(-0.95, 0, 0.14), hlL=(1.5, 0, 0), hrL=(1.5, 0, 0),
    earL=(-0.1, 0, 0), earR=(-0.1, 0, 0),
    tail=(-0.72, [(-4, 25), (-2, 60), (0, 92), (0, 118), (2, 138)]),
)

GROOM = pose(   # sitting, the left paw brought up in front of the mouth, the head bent to it
    y=-0.25, z=-0.05,
    root=(-0.62, 0, 0), chest=(-0.06, 0, 0), neck=(1.0, 0, 0.1), head=(0.3, 0, 0.15),
    flU=(-2.2, 0, -0.35), flL=(2.1, 0, 0), flP=(0.7, 0, 0), frU=(0.72, 0, 0), frL=(-0.06, 0, 0),
    hlU=(-0.95, 0, -0.14), hrU=(-0.95, 0, 0.14), hlL=(1.5, 0, 0), hrL=(1.5, 0, 0),
    earL=(0.15, 0, 0.1), earR=(0.15, 0, -0.1),
    tail=(-0.62, [(-4, 25), (-2, 60), (0, 92), (0, 118), (2, 138)]),
)

WATCH = pose(   # sitting with the head raised, watching something above it: out of the window
    y=-0.25, z=-0.05,
    root=(-0.62, 0, 0), chest=(-0.1, 0, 0), neck=(0.05, 0, 0), head=(-0.35, 0, 0),
    flU=(0.72, 0, 0), frU=(0.72, 0, 0), flL=(-0.06, 0, 0), frL=(-0.06, 0, 0),
    hlU=(-0.95, 0, -0.14), hrU=(-0.95, 0, 0.14), hlL=(1.5, 0, 0), hrL=(1.5, 0, 0),
    earL=(-0.15, 0, 0), earR=(-0.15, 0, 0),
    tail=(-0.62, [(-4, 25), (-2, 60), (0, 92), (0, 118), (2, 138)]),
)

SCRATCH = pose(   # up on its hind legs, front paws on a post in front of it
    y=0.12, z=-0.08,
    root=(-1.1, 0, 0), hips=(0.15, 0, 0), chest=(-0.1, 0, 0), neck=(1.0, 0, 0),
    flU=(-1.0, 0, 0.1), frU=(-1.0, 0, -0.1), flL=(0.5, 0, 0), frL=(0.5, 0, 0),
    hlU=(0.95, 0, 0), hrU=(0.95, 0, 0), hlL=(0.1, 0, 0), hrL=(0.1, 0, 0), hlP=(0.0, 0, 0), hrP=(0.0, 0, 0),
    tail=(-0.95, [(-15, 0), (-25, 0), (-30, 0), (-25, 0), (-15, 0)]),
)

# Poses that stand on their paws, and which paws: once the skeleton is known (kinematics.load),
# plant() bends those legs so the paws stand on the floor where the table put them (forward,
# back, apart), however the body above is turned. The tables alone left the paws of the eating
# cat deep under the floor and the arched cat's on tiptoe in the air.
# Resting poses (spec 10, stage D).

# The loaf: lying upright with every paw tucked out of sight under the body, head up, the tail
# wrapped round. The legs are given straight down here; plant() folds them under the body to the
# floor (elbows back, knees forward), which is exactly how a loafing cat's legs lie.
LOAF = pose(
    y=-0.4,
    root=(0.02, 0, 0), neck=(0.45, 0, 0),
    earL=(0.05, 0, 0.08), earR=(0.05, 0, -0.08),
    tail=(0.02, [(-26, 30), (-12, 70), (-4, 105), (0, 135), (0, 160)]),
)

# On its side in the sun: rolled over onto its right side, legs out loose, the head resting with
# the face turned back up a little, the tail out behind along the floor.
SIDE = pose(
    y=-0.5,
    root=(0, 0, 1.3), hips=(0, -0.1, 0), chest=(0.05, 0.08, 0), neck=(0.15, 0, -0.55), head=(0.1, 0, -0.2),
    flU=(-0.55, 0, 0.1), frU=(-0.35, 0, -0.05), flL=(0.45, 0, 0), frL=(0.3, 0, 0), flP=(0.3, 0, 0), frP=(0.2, 0, 0),
    hlU=(-0.45, 0, -0.1), hrU=(-0.3, 0, 0.05), hlL=(0.5, 0, 0), hrL=(0.35, 0, 0), hlP=(0.3, 0, 0), hrP=(0.2, 0, 0),
    earL=(0.15, 0, 0.1), earR=(0.15, 0, -0.1),
    tail=(0, [(-6, 10), (-4, 20), (-2, 28), (0, 34), (0, 38)]),
)

# Belly up: on its back (twisted a little onto the right side, as cats lie), front paws curled
# over the chest, hind legs loose and apart, the head turned on its side towards you. Trust.
BELLY = pose(
    y=-0.47,
    root=(0, 0, 2.6), hips=(0, -0.15, 0), neck=(0.1, 0, -1.25), head=(0, 0.1, -0.35),
    flU=(-1.0, 0, 0.15), frU=(-0.85, 0, -0.15), flL=(1.35, 0, 0), frL=(1.2, 0, 0), flP=(0.9, 0, 0), frP=(0.8, 0, 0),
    hlU=(-0.75, 0, -0.4), hrU=(-0.6, 0, 0.4), hlL=(0.55, 0, 0), hrL=(0.45, 0, 0), hlP=(0.4, 0, 0), hrP=(0.3, 0, 0),
    earL=(0.2, 0, 0.15), earR=(0.2, 0, -0.15),
    tail=(0, [(-4, -20), (-2, -40), (0, -60), (0, -75), (0, -85)]),
)

# Crouched in the litter box: hind legs folded deep, the rump low, front legs straight, the tail
# held straight out behind and up off the sand, the head up and alert.
SQUAT = pose(
    y=-0.17,
    root=(-0.3, 0, 0), hips=(0.2, 0, 0), chest=(0.05, 0, 0), neck=(0.35, 0, 0),
    flU=(0.25, 0, 0), frU=(0.25, 0, 0),
    earL=(-0.1, 0, 0.1), earR=(-0.1, 0, -0.1),
    tail=(-0.3, [(18, 0), (22, 0), (24, 0), (22, 0), (18, 0)]),
)

STANDING = [(EAT, LEGS), (BOW, LEGS), (ANGRY, LEGS), (STRETCH_FRONT, LEGS), (STRETCH_BACK, ['fl', 'fr', 'hr']),
            (SCRATCH, ['hl', 'hr']), (LOAF, LEGS), (SQUAT, LEGS)]


def plant(kin):
    """Put the paws of the STANDING poses on the floor (changes those poses in place). `kin`: the kinematics module, loaded."""
    floor = kin.ankle_height()
    for p, legs in STANDING:
        at = kin.paws(p)
        feet = {leg: Vector((at[leg].x, floor, at[leg].z)) for leg in legs}
        p['rot'].update(kin.solve(p, feet)['rot'])


# ---------------------------------------------------------------- cycles
# (the gaits — walk, stalk, trot, run — are in moves.py: their paws are placed by the leg rules)

def groom(ph):
    """Licking the paw: the head bobs onto it in short strokes."""
    return add(GROOM, neck=(max(0.0, math.sin(ph * 3)) * 0.12, 0, 0), flL=(math.sin(ph * 3) * 0.08, 0, 0))


def beg(ph):
    """Sitting up and asking: the lifted paw pats the air now and then."""
    tap = max(0.0, math.sin(ph)) ** 3
    return add(BEG, flU=(-tap * 0.25, 0, 0), flL=(tap * 0.3, 0, 0), head=(0, 0, math.sin(ph) * 0.06))


def scratch(ph):
    """Scratching: the front paws drag down the post in turns."""
    a, b = math.sin(ph), math.sin(ph + math.pi)
    return add(SCRATCH, flU=(a * 0.25, 0, 0), frU=(b * 0.25, 0, 0), flL=(max(0.0, -a) * 0.4, 0, 0), frL=(max(0.0, -b) * 0.4, 0, 0))


def mix(a, b, k):
    """Between two poses, k = 0..1, eased in and out."""
    k = k * k * (3 - 2 * k)
    out = {'y': a['y'] + (b['y'] - a['y']) * k, 'z': a['z'] + (b['z'] - a['z']) * k, 'rot': {}}
    for name in set(a['rot']) | set(b['rot']):
        out['rot'][name] = a['rot'].get(name, Quaternion()).slerp(b['rot'].get(name, Quaternion()), k)
    return out


def sequence(keys, t):
    """The pose at t (0..1) of a run of (time, pose) keys."""
    for (t0, a), (t1, b) in zip(keys, keys[1:]):
        if t <= t1:
            return a if t1 == t0 else mix(a, b, (t - t0) / (t1 - t0))
    return keys[-1][1]


def stretch(t):
    """The stretch after a nap, t = 0..1: front half, hold, the body forward and a hind leg back, hold, stand."""
    return sequence([(0.0, STAND), (0.16, STRETCH_FRONT), (0.45, STRETCH_FRONT), (0.6, STRETCH_BACK), (0.82, STRETCH_BACK), (1.0, STAND)], t)
