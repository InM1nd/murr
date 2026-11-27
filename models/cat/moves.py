# Motions whose paws must stay put on the floor, made with the leg rules of kinematics.py:
#
#   gaits       — walk, stalk, trot and run, whose paws, while down, move back at exactly the
#                 gait's speed, so played at that speed the cat's paws do not slide (the game
#                 reads the speeds from cat.json);
#   transitions — sitting down, getting up, lying down, curling up and back: the body moves part
#                 by part (the end that leads first, the head, ears and tail last), the paws stay
#                 on the floor and only shift when they must, and each clip starts exactly in the
#                 pose it leaves and ends exactly in the pose it reaches, so the game can hand over
#                 to the still pose with no jump;
#   jump        — the pounce: a crouch first, paws planted until they push off, a real arc.

import math

from mathutils import Quaternion, Vector

import kinematics as K
from poses import BELLY, BOW, LIE, SIDE, SIT, SLEEP, SQUAT, STAND, add, pose, sequence

RUN_SPEED = 3.4          # cat units per second; the game runs at this speed (cat/motion/pace.ts GAIT_SPEED)
RUN_FRAMES = 12          # one stride, at 30 frames a second: 0.4 s


def smooth(k):
    k = max(0.0, min(1.0, k))
    return k * k * (3 - 2 * k)


# ---------------------------------------------------------------- gaits
#
# Every gait is the same rule with its own numbers: each paw, while it is down, moves back under
# the body at exactly the gait's speed (so played at that speed, which cat.json tells the game, it
# does not slide), then swings forward, lifted and toe pointed, to come down ahead. When in the
# stride each paw comes down makes the gait: a walk sets them down one after another (hind left,
# front left, hind right, front right), a trot in diagonal pairs, a run front pair then hind pair.
# The body over the paws rises and dips with them; the head is kept steady against the body's
# rocking, as a cat's is, except in the run.
#
# Standing, the cat's legs are all but straight (hip to ankle 0.52, the leg 0.521 long), so a paw
# can hardly reach forward or back at all. A stride needs the paw a good way ahead and behind,
# so the rule lowers the body as far as that takes, with some slack: the legs bend, as a cat's do
# on the move. (Without it the paws could not get where they were sent and slid.)
REACH_SLACK = 0.9         # a leg is never asked to reach further than this share of its length
MISS: dict = {}           # gait → the furthest a paw that is down missed its spot (for the build log)


def body_drop(reach):
    """How far the body must come down for the paws to reach `reach`/2 ahead and behind their hips."""
    drop = 0.0
    for leg in K.LEGS:
        U, L, P = (K.REST[leg + s] for s in 'ULP')
        length = (L - U).length + (P - L).length
        down = U.y - K.ankle_height()
        h = reach / 2 + abs(P.z - U.z)
        v = math.sqrt(max(0.0, (REACH_SLACK * length) ** 2 - h * h))
        drop = max(drop, down - v)
    return drop


def stride(ph, frames, speed, phase, duty, lift, body, name):
    """A pose at phase ph (0..2π) of one stride: `body` lowered as the reach needs, with the legs placed by the rule above."""
    f = ph / (2 * math.pi)
    reach = speed * duty * frames / 30                    # how far a paw travels back while it is down
    # (a gait that already goes low, as the stalk does, is lowered only as far as it still must)
    body = {**body, 'y': body['y'] - max(0.0, body_drop(reach) + min(0.0, body['y']))}
    feet, turn = {}, {}
    for leg in K.LEGS:
        home = K.REST[leg + 'P']
        u = (f - phase[leg]) % 1.0
        if u < duty:                                      # down: moving back under the body as it goes on
            k = u / duty
            dz, up, toe = reach / 2 - reach * k, 0.0, 0.0
        else:                                             # up: swinging forward to come down ahead
            k = (u - duty) / (1 - duty)
            dz = -reach / 2 + reach * smooth(k)
            up, toe = lift * math.sin(math.pi * k), 0.7 * math.sin(math.pi * k)
        feet[leg] = Vector((home.x, K.ankle_height() + up, home.z + dz))
        turn[leg] = Quaternion((1, 0, 0), toe)
    out = K.solve(body, feet, turn)
    at = K.paws(out)
    for leg in K.LEGS:
        if (f - phase[leg]) % 1.0 < duty:
            MISS[name] = max(MISS.get(name, 0.0), (at[leg] - feet[leg]).length)
    return out


def steady_head(p, x=0.0, y=0.0, z=0.0):
    """`p` with the neck turned back against the body's rocking (x, y, z: how the body rocks), so the head stays level."""
    return add(p, neck=(-x, -y, -z))


# the run: a bound — front pair, then hind pair; the back flexes and stretches
RUN_BODY = pose(
    neck=(-0.15, 0, 0), earL=(0.35, 0, 0.3), earR=(0.35, 0, -0.3),
    tail=(0, [(18, 0), (12, 0), (8, 0), (6, 0), (6, 0)]),                 # streaming out behind
)
RUN_PHASE = {'fl': 0.0, 'fr': 0.07, 'hl': 0.5, 'hr': 0.57}
RUN_DUTY = 0.32          # share of the stride a paw is down
RUN_LIFT = 0.17


def run(ph):
    """One stride of a bounding run at RUN_SPEED, phase 0..2π. The body flexes and stretches; the paws are placed."""
    body = add(RUN_BODY,
               hips=(math.sin(ph) * 0.2, 0, 0), chest=(-math.sin(ph) * 0.16, 0, 0),
               root=(math.sin(ph + 0.6) * 0.08, 0, 0), tail2=(math.sin(ph) * 0.12, 0, 0))
    body['y'] = 0.04 * max(0.0, math.sin(2 * ph - 0.4))
    return stride(ph, RUN_FRAMES, RUN_SPEED, RUN_PHASE, RUN_DUTY, RUN_LIFT, body, 'run')


# the walk: four beats, hind left – front left – hind right – front right; the body rocks a little
# from side to side over the paw that is down, dips twice a stride, the tail sways the other way
WALK_SPEED = 1.6          # short legs: a saunter (the game's speeds are cat/motion/pace.ts GAIT_SPEED)
WALK_FRAMES = 14          # 0.47 s a stride
WALK_PHASE = {'hl': 0.0, 'fl': 0.25, 'hr': 0.5, 'fr': 0.75}
WALK_BODY = pose(tail=(0, [(50, 0), (63, 0), (68, 0), (52, 0), (28, 0)]))


def walk(ph):
    """One stride of the walk at WALK_SPEED."""
    s, c2 = math.sin(ph), math.cos(2 * ph)
    roll, sway = 0.035 * s, 0.07 * s
    body = add(WALK_BODY, root=(0.015 * c2, 0, roll), hips=(0, sway, 0), chest=(0, -sway * 0.8, 0),
               tail1=(0, -0.14 * s, 0), tail4=(0.04 * c2, 0, 0))
    body['y'] = 0.012 * c2
    return stride(ph, WALK_FRAMES, WALK_SPEED, WALK_PHASE, 0.6, 0.1, steady_head(body, 0.015 * c2, -sway * 0.8, roll), 'walk')


# the stalk: low and slow, nose forward, ears up, tail low behind; each paw set down with care
SNEAK_SPEED = 0.9
SNEAK_FRAMES = 27         # 0.9 s a stride
SNEAK_BODY = pose(
    y=-0.17, root=(0.08, 0, 0), chest=(0.06, 0, 0), neck=(-0.42, 0, 0), head=(0.1, 0, 0),
    earL=(-0.25, 0, -0.05), earR=(-0.25, 0, 0.05),
    tail=(0.08, [(-2, 0), (-6, 0), (-6, 0), (-2, 0), (4, 0)]),
)


def sneak(ph):
    """One stride of the stalk at SNEAK_SPEED."""
    s = math.sin(ph)
    body = add(SNEAK_BODY, root=(0, 0, 0.02 * s), hips=(0, 0.05 * s, 0), chest=(0, -0.04 * s, 0), tail6=(0.1 * math.sin(2 * ph), 0, 0))
    body['y'] += 0.006 * math.cos(2 * ph)
    return stride(ph, SNEAK_FRAMES, SNEAK_SPEED, WALK_PHASE, 0.7, 0.07, steady_head(body, 0, -0.04 * s, 0.02 * s), 'sneak')


# the trot: diagonal pairs, a springy bounce twice a stride, tail up
TROT_SPEED = 2.4
TROT_FRAMES = 12          # 0.4 s a stride
TROT_PHASE = {'fl': 0.0, 'hr': 0.0, 'fr': 0.5, 'hl': 0.5}
TROT_BODY = pose(neck=(-0.08, 0, 0), tail=(0, [(55, 0), (70, 0), (75, 0), (60, 0), (35, 0)]))


def trot(ph):
    """One stride of the trot at TROT_SPEED."""
    s, c2 = math.sin(ph), math.cos(2 * ph)
    body = add(TROT_BODY, root=(0.02 * c2, 0, 0.02 * s), hips=(0, 0.05 * s, 0), chest=(0, -0.05 * s, 0), tail3=(0.06 * c2, 0, 0))
    body['y'] = 0.02 * c2
    return stride(ph, TROT_FRAMES, TROT_SPEED, TROT_PHASE, 0.46, 0.13, steady_head(body, 0.02 * c2, -0.05 * s, 0.02 * s), 'trot')


# ---------------------------------------------------------------- transitions

# how late each part starts (a share of the move): the hind end leading, or the front end
REAR_FIRST = {'root': 0, 'hips': 0, 'loin': 0.03, 'hl': 0, 'hr': 0, 'ribs': 0.08, 'chest': 0.14, 'fl': 0.14, 'fr': 0.14,
              'neck': 0.24, 'head': 0.32, 'ear': 0.38, 'tail': 0.1}
FRONT_FIRST = {'chest': 0, 'ribs': 0.04, 'fl': 0, 'fr': 0, 'neck': 0.06, 'head': 0.12, 'root': 0.1, 'loin': 0.14, 'hips': 0.18,
               'hl': 0.2, 'hr': 0.2, 'ear': 0.3, 'tail': 0.14}


def delay(order, bone):
    if bone.startswith('tail'):
        return min(0.45, order['tail'] + int(bone[4:]) * 0.035)
    if bone.startswith('ear'):
        return order['ear']
    return order.get(bone, order.get(bone[:2], 0.1))


def blend(a, b, t, order):
    """Pose between a and b at t (0..1), each bone in its own time (delay) and eased."""
    out = {'rot': {}}
    k_body = smooth((t - order['root']) / (1 - order['root']))
    out['y'] = a['y'] + (b['y'] - a['y']) * k_body
    out['z'] = a['z'] + (b['z'] - a['z']) * k_body
    for name in K.ORDER:
        d = delay(order, name)
        k = smooth((t - d) / (1 - d))
        out['rot'][name] = a['rot'].get(name, Quaternion()).slerp(b['rot'].get(name, Quaternion()), k)
    return out


def transition(a, b, t, order):
    """
    From pose a to pose b. The body by `blend`; the paws go from where they stand in a to where
    they stand in b, lifting a little only if they have far to go, with the legs bent to them by
    the rules. At the very start and end the legs ease into and out of exactly a's and b's.
    """
    body = blend(a, b, t, order)
    pa, pb = K.paws(a), K.paws(b)
    feet = {}
    for leg in K.LEGS:
        d = delay(order, leg + 'U')
        k = smooth((t - d) / (1 - d))
        p = pa[leg].lerp(pb[leg], k)
        far = (pb[leg] - pa[leg]).length
        if far > 0.12:
            p.y += min(0.08, far * 0.25) * math.sin(math.pi * k)
        feet[leg] = p
    placed = K.solve(body, feet)
    w = smooth(t / 0.15) * (1 - smooth((t - 0.82) / 0.18))     # the rules hold in the middle, the poses at the ends
    for leg in K.LEGS:
        for part in ('U', 'L', 'P'):
            n = leg + part
            placed['rot'][n] = body['rot'][n].slerp(placed['rot'][n], w)
    return placed


def then(first, second, split):
    """Two moves one after the other: `first` for t in 0..split, `second` after."""
    return lambda t: first(t / split) if t < split else second((t - split) / (1 - split))


sitdown = lambda t: transition(STAND, SIT, t, REAR_FIRST)       # the rump goes down first
standup = lambda t: transition(SIT, STAND, t, FRONT_FIRST)      # it pushes up on the front legs
liedown = lambda t: transition(STAND, LIE, t, REAR_FIRST)
getup = lambda t: transition(LIE, STAND, t, FRONT_FIRST)
sit2lie = lambda t: transition(SIT, LIE, t, FRONT_FIRST)        # the front paws walk forward
lie2sit = lambda t: transition(LIE, SIT, t, FRONT_FIRST)
curlup = then(liedown, lambda t: blend(LIE, SLEEP, t, REAR_FIRST), 0.55)
uncurl = then(lambda t: blend(SLEEP, LIE, t, FRONT_FIRST), getup, 0.4)

# ---------------------------------------------------------------- jump

# The pounce, in place: the cat gathers itself low (the anticipation), the front paws leave first
# and the hind legs push until they are straight, it flies up with the front legs reaching and the
# hind ones trailing, comes down front paws first with the hind legs tucked under, and the landing
# sinks into the legs before it stands. While a paw is down it stays on its spot (the leg rules
# bend the leg over it); in the air the legs follow the poses below.
JUMP_FRAMES = 24         # 0.8 s
# when each pair of paws leaves the floor and comes down again (shares of the jump)
JUMP_OFF = {'f': 0.30, 'h': 0.38}
JUMP_ON = {'f': 0.68, 'h': 0.76}
JUMP_AIR = [JUMP_OFF['h'], JUMP_ON['f']]       # all four paws off the floor

_CROUCH = pose(
    z=-0.05,
    root=(0.12, 0, 0), hips=(-0.12, 0, 0), chest=(0.06, 0, 0), neck=(-0.45, 0, 0), head=(0.1, 0, 0),
    earL=(-0.25, 0, 0.1), earR=(-0.25, 0, -0.1),
    tail=(0.12, [(-5, 0), (-10, 0), (-8, 0), (0, 0), (12, 0)]),
)
_PUSH = pose(       # rearing up off the hind legs, the front legs already reaching
    z=0.04,
    root=(-0.42, 0, 0), hips=(0.12, 0, 0), chest=(-0.15, 0, 0), neck=(-0.15, 0, 0),
    flU=(-1.5, 0, 0.05), frU=(-1.5, 0, -0.05), flL=(0.6, 0, 0), frL=(0.6, 0, 0), flP=(0.4, 0, 0), frP=(0.4, 0, 0),
    earL=(0.15, 0, 0), earR=(0.15, 0, 0),
    tail=(-0.42, [(0, 0), (4, 0), (8, 0), (8, 0), (4, 0)]),
)
_APEX = pose(       # stretched out: front legs ahead, hind legs trailing, toes pointed
    z=0.12,
    root=(-0.05, 0, 0), hips=(-0.15, 0, 0), neck=(-0.1, 0, 0),
    flU=(-1.25, 0, 0.05), frU=(-1.25, 0, -0.05), flL=(0.35, 0, 0), frL=(0.35, 0, 0), flP=(0.3, 0, 0), frP=(0.3, 0, 0),
    hlU=(0.75, 0, 0), hrU=(0.75, 0, 0), hlL=(0.1, 0, 0), hrL=(0.1, 0, 0), hlP=(0.6, 0, 0), hrP=(0.6, 0, 0),
    earL=(0.25, 0, 0), earR=(0.25, 0, 0),
    tail=(-0.05, [(5, 0), (8, 0), (10, 0), (10, 0), (8, 0)]),
)
_REACH = pose(      # coming down: nose down, front legs straight to the floor, hind legs tucked under
    z=0.08,
    root=(0.35, 0, 0), hips=(0.2, 0, 0), chest=(0.05, 0, 0), neck=(-0.5, 0, 0),
    flU=(-0.55, 0, 0.05), frU=(-0.55, 0, -0.05), flL=(-0.1, 0, 0), frL=(-0.1, 0, 0), flP=(-0.3, 0, 0), frP=(-0.3, 0, 0),
    hlU=(-0.9, 0, 0), hrU=(-0.9, 0, 0), hlL=(1.1, 0, 0), hrL=(1.1, 0, 0), hlP=(-0.3, 0, 0), hrP=(-0.3, 0, 0),
    tail=(0.35, [(25, 0), (30, 0), (30, 0), (25, 0), (15, 0)]),
)
_LAND = pose(
    z=0.04,
    root=(0.2, 0, 0), hips=(0.05, 0, 0), chest=(0.1, 0, 0), neck=(-0.3, 0, 0),
    tail=(0.2, [(30, 0), (40, 0), (45, 0), (35, 0), (20, 0)]),
)
_JUMP_KEYS = [(0.0, STAND), (0.2, _CROUCH), (0.27, _CROUCH), (0.36, _PUSH), (0.52, _APEX), (0.68, _REACH), (0.8, _LAND), (1.0, STAND)]


def jump_height(t):
    """How high the body is over the jump: down into the crouch, a push that speeds up, a fall
    that does not slow down at either end (the arc of a thrown thing), and the landing taken in the legs."""
    if t < 0.2:
        return -0.17 * smooth(t / 0.2)
    if t < 0.28:
        return -0.17
    a, b = JUMP_AIR
    if t < a:
        k = (t - 0.28) / (a - 0.28)
        return -0.17 + 0.25 * k * k
    if t < b:
        s = (t - a) / (b - a)
        return 0.08 - 0.03 * s + 4 * 0.36 * s * (1 - s)
    if t < 0.8:
        k = (t - b) / (0.8 - b)
        return 0.05 - 0.17 * (1 - (1 - k) ** 2)
    return -0.12 * (1 - smooth((t - 0.8) / 0.2))


def jump(t):
    """The pounce at t (0..1)."""
    body = sequence(_JUMP_KEYS, t)
    body['y'] = jump_height(t)
    floor = K.ankle_height()
    feet = {leg: Vector((K.REST[leg + 'P'].x, floor, K.REST[leg + 'P'].z)) for leg in K.LEGS}
    placed = K.solve(body, feet)
    for leg in K.LEGS:
        off, on = JUMP_OFF[leg[0]], JUMP_ON[leg[0]]
        down = 1 - smooth((t - off) / 0.04) + smooth((t - on) / 0.03)     # 1 while the paw is on the floor
        for part in ('U', 'L', 'P'):
            n = leg + part
            placed['rot'][n] = body['rot'].get(n, Quaternion()).slerp(placed['rot'][n], min(1.0, down))
    return placed


# onto its side and its back, and back again (spec 10, stage D)
flop = lambda t: blend(LIE, SIDE, t, REAR_FIRST)                # the rump rolls over first, the head follows
unflop = lambda t: blend(SIDE, LIE, t, FRONT_FIRST)
roll = then(flop, lambda t: blend(SIDE, BELLY, t, FRONT_FIRST), 0.5)
unroll = then(lambda t: blend(BELLY, SIDE, t, REAR_FIRST), unflop, 0.5)


# name → (frames, function of t 0..1): the transitions the game plays between still poses
TRANSITIONS = {
    'sitdown': (24, sitdown), 'standup': (18, standup), 'liedown': (30, liedown), 'getup': (24, getup),
    'sit2lie': (24, sit2lie), 'lie2sit': (24, lie2sit), 'curlup': (45, curlup), 'uncurl': (33, uncurl),
    'flop': (27, flop), 'unflop': (24, unflop), 'roll': (42, roll), 'unroll': (36, unroll),
}


# ---------------------------------------------------------------- little things it does now and then
#
# Each starts and ends exactly in the pose it is done from, so the game can lay it over that pose
# and take it away again without a jump. Paws that stay down are kept on their spots by the leg
# rules; the paw that does the work follows a path of its own.

def hold(t, a, b, c, d):
    """Up from a to b, held, down from c to d (shares of the move)."""
    return smooth((t - a) / (b - a)) * (1 - smooth((t - c) / (d - c)))


def with_paws(base, body, moving, t_in):
    """`body` with the paws of `base` kept where they stand, and the paws in `moving` ({leg: (spot, toe turn)}) sent
    to their spots; the rules hold only while `t_in` (0..1) is up, the table's legs elsewhere."""
    at = K.paws(base)
    feet = {leg: at[leg] for leg in K.LEGS}
    turn = {}
    for leg, (spot, toe) in moving.items():
        feet[leg] = spot
        turn[leg] = toe
    placed = K.solve(body, feet, turn)
    for leg in K.LEGS:
        for part in 'ULP':
            n = leg + part
            placed['rot'][n] = body['rot'].get(n, Quaternion()).slerp(placed['rot'][n], t_in)
    return placed


def earscratch(t):
    """Sitting, the left hind paw comes up to the ear and scratches fast; the head leans down into it."""
    e = hold(t, 0, 0.22, 0.78, 1)
    body = add(SIT, root=(0, 0, 0.1 * e), neck=(0.22 * e, 0.2 * e, -0.3 * e), head=(0.1 * e, 0.1 * e, -0.1 * e))
    pos, _ = K.fk(body)
    ear = pos['earL']
    rest = K.paws(SIT)['hl']
    scratch = 0.035 * math.sin(t * 2 * math.pi * 7) * hold(t, 0.25, 0.32, 0.7, 0.76)
    spot = rest.lerp(ear + Vector((0.02, -0.2 + scratch, -0.1)), e)
    return with_paws(SIT, body, {'hl': (spot, Quaternion((1, 0, 0), -1.0 * e))}, smooth(t / 0.12) * (1 - smooth((t - 0.88) / 0.12)))


def dig(t):
    """In the litter box: one front paw scrapes the sand back twice, then the other once."""
    def scrape(k):                                         # 0..1 of one scrape → (forward, up)
        if k < 0.35:                                       # reaching forward, lifted
            s = smooth(k / 0.35)
            return 0.13 * s, 0.06 * math.sin(math.pi * s)
        s = smooth((k - 0.35) / 0.65)                      # pulled back along the sand
        return 0.13 - 0.25 * s, 0.0
    at = K.paws(SQUAT)
    moving = {}
    for leg, a, b in (('fl', 0.0, 0.33), ('fl', 0.33, 0.66), ('fr', 0.66, 1.0)):
        if a <= t < b:
            f, u = scrape((t - a) / (b - a))
            moving[leg] = (at[leg] + Vector((0, u, f)), Quaternion((1, 0, 0), -0.3 * u / 0.06))
    body = add(SQUAT, neck=(0.25 * hold(t, 0, 0.1, 0.9, 1), 0, 0))     # it looks down at what it is doing
    return with_paws(SQUAT, body, moving, smooth(t / 0.06) * (1 - smooth((t - 0.94) / 0.06)))


def bat(t):
    """In the play bow, a swipe with the right front paw: up, out, and down again."""
    home = K.paws(BOW)['fr']
    up = Vector((0, 0.28, 0.05))
    out = Vector((-0.02, 0.07, 0.34))
    if t < 0.35:
        spot = home + up * smooth(t / 0.35)
    elif t < 0.6:
        spot = home + up.lerp(out, smooth((t - 0.35) / 0.25))
    else:
        spot = home + out * (1 - smooth((t - 0.6) / 0.4))
    toe = Quaternion((1, 0, 0), -0.6 * hold(t, 0.1, 0.4, 0.7, 1))
    body = add(BOW, chest=(-0.08 * hold(t, 0.2, 0.45, 0.6, 1), 0, 0))
    return with_paws(BOW, body, {'fr': (spot, toe)}, smooth(t / 0.08) * (1 - smooth((t - 0.92) / 0.08)))


# name → (frames, function of t 0..1, the pose it is done from)
ONCE = {
    'earscratch': (48, earscratch, 'sit'), 'dig': (60, dig, 'squat'), 'bat': (21, bat, 'bow'),
}
