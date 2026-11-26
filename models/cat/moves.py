# Motions whose paws must stay put on the floor, made with the leg rules of kinematics.py:
#
#   run         — a bounding run whose paws, while down, move back at exactly the running speed,
#                 so played at that speed the cat's paws do not slide (the game reads the speed
#                 from cat.json);
#   transitions — sitting down, getting up, lying down, curling up and back: the body moves part
#                 by part (the end that leads first, the head, ears and tail last), the paws stay
#                 on the floor and only shift when they must, and each clip starts exactly in the
#                 pose it leaves and ends exactly in the pose it reaches, so the game can hand over
#                 to the still pose with no jump.

import math

from mathutils import Quaternion, Vector

import kinematics as K
from poses import LIE, SIT, SLEEP, STAND, add, pose

RUN_SPEED = 3.4          # cat units per second; the game runs at this speed (cat3dview.ts RUN_SPEED)
RUN_FRAMES = 12          # one stride, at 30 frames a second: 0.4 s


def smooth(k):
    k = max(0.0, min(1.0, k))
    return k * k * (3 - 2 * k)


# ---------------------------------------------------------------- run

RUN_BODY = pose(
    neck=(-0.15, 0, 0), earL=(0.35, 0, 0.3), earR=(0.35, 0, -0.3),
    tail=(0, [(18, 0), (12, 0), (8, 0), (6, 0), (6, 0)]),                 # streaming out behind
)
# when in the stride each paw comes down (a fraction of it): the front pair, then the hind pair
RUN_PHASE = {'fl': 0.0, 'fr': 0.07, 'hl': 0.5, 'hr': 0.57}
RUN_DUTY = 0.38          # share of the stride a paw is down
RUN_LIFT = 0.17


def run(ph):
    """One stride of a bounding run at RUN_SPEED, phase 0..2π. The body flexes and stretches; the paws are placed."""
    f = ph / (2 * math.pi)
    T = RUN_FRAMES / 30
    reach = RUN_SPEED * RUN_DUTY * T                      # how far a paw travels back while it is down
    body = add(RUN_BODY,
               hips=(math.sin(ph) * 0.2, 0, 0), chest=(-math.sin(ph) * 0.16, 0, 0),
               root=(math.sin(ph + 0.6) * 0.08, 0, 0), tail2=(math.sin(ph) * 0.12, 0, 0))
    body['y'] = 0.01 + 0.04 * max(0.0, math.sin(2 * ph - 0.4))
    feet, turn = {}, {}
    for leg in K.LEGS:
        home = K.REST[leg + 'P']
        u = (f - RUN_PHASE[leg]) % 1.0
        if u < RUN_DUTY:                                  # down: moving back under the body as it runs on
            k = u / RUN_DUTY
            dz, lift, toe = reach / 2 - reach * k, 0.0, 0.0
        else:                                             # up: swinging forward to come down ahead
            k = (u - RUN_DUTY) / (1 - RUN_DUTY)
            dz = -reach / 2 + reach * smooth(k)
            lift, toe = RUN_LIFT * math.sin(math.pi * k), 0.7 * math.sin(math.pi * k)
        feet[leg] = Vector((home.x, K.ankle_height() + lift, home.z + dz))
        turn[leg] = Quaternion((1, 0, 0), toe)
    return K.solve(body, feet, turn)


# ---------------------------------------------------------------- transitions

# how late each part starts (a share of the move): the hind end leading, or the front end
REAR_FIRST = {'root': 0, 'hips': 0, 'hl': 0, 'hr': 0, 'chest': 0.14, 'fl': 0.14, 'fr': 0.14,
              'neck': 0.24, 'head': 0.32, 'ear': 0.38, 'tail': 0.1}
FRONT_FIRST = {'chest': 0, 'fl': 0, 'fr': 0, 'neck': 0.06, 'head': 0.12, 'root': 0.1, 'hips': 0.18,
               'hl': 0.2, 'hr': 0.2, 'ear': 0.3, 'tail': 0.14}


def delay(order, bone):
    if bone.startswith('tail'):
        return min(0.45, order['tail'] + int(bone[4:]) * 0.035)
    if bone.startswith('ear'):
        return order['ear']
    return order.get(bone[:2], order.get(bone, 0.1))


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

# name → (frames, function of t 0..1): the transitions the game plays between still poses
TRANSITIONS = {
    'sitdown': (24, sitdown), 'standup': (18, standup), 'liedown': (30, liedown), 'getup': (24, getup),
    'sit2lie': (24, sit2lie), 'lie2sit': (24, lie2sit), 'curlup': (45, curlup), 'uncurl': (33, uncurl),
}
