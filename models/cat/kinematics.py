# The leg rules the clips are made with: where the joints of a pose are (forward kinematics),
# and how to bend a leg so its paw stands on a given spot (two-bone IK: elbows bend back, knees
# forward). The same maths as the game's src/cat/motion/ik.ts, so a motion keyed here and the
# game's own stepping agree. Instead of a control rig in Blender (Rigify, IK constraints), the
# rules run here and the clips get plain rotation keys: predictable, and with the game's axes.
#
# Game space throughout: x to the cat's left, y up, z towards its nose. Every bone rests
# unrotated (rig.py), so a pose's turns are in these axes.

from mathutils import Quaternion, Vector

LEGS = ['fl', 'fr', 'hl', 'hr']

# filled in by load() from the armature: where each joint rests, and each bone's parent
REST: dict = {}
PARENT: dict = {}
ORDER: list = []


def load(arm):
    """Read the skeleton at rest (parents before children)."""
    REST.clear(); PARENT.clear(); ORDER.clear()
    for b in arm.data.bones:                     # bones come parents-first
        h = b.head_local
        REST[b.name] = Vector((h.x, h.z, -h.y))
        PARENT[b.name] = b.parent.name if b.parent else None
        ORDER.append(b.name)


def fk(p):
    """Where every joint of pose `p` is, and how every bone is turned in the cat's space."""
    pos, turn = {}, {}
    for name in ORDER:
        q = p['rot'].get(name, Quaternion())
        par = PARENT[name]
        if par is None:
            pos[name] = REST[name] + Vector((0, p['y'], p['z']))
            turn[name] = q.copy()
        else:
            pos[name] = pos[par] + turn[par] @ (REST[name] - REST[par])
            turn[name] = turn[par] @ q
    return pos, turn


def paws(p):
    """Where the four paws (their ankle joints) are in pose `p`."""
    pos, _ = fk(p)
    return {leg: pos[leg + 'P'].copy() for leg in LEGS}


def knee_for(hip, target, l1, l2, pole):
    """The knee of the chain hip –l1– knee –l2– ankle reaching `target`, bent towards `pole`."""
    d_vec = target - hip
    d0 = d_vec.length or 1e-6
    d = min(l1 + l2 - 1e-4, max(abs(l1 - l2) + 1e-4, d0))
    u = d_vec / d0
    side = pole - u * pole.dot(u)
    side = side.normalized() if side.length > 1e-9 else Vector((0, 0, 1))
    cos_a = (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d)
    return hip + u * (l1 * cos_a) + side * (l1 * max(0.0, 1 - cos_a * cos_a) ** 0.5)


def ankle_height():
    """How high a paw's ankle joint is when the paw stands flat on the floor."""
    return REST['flP'].y


def solve(p, feet, paw_turn=None):
    """
    Pose `p` with its legs bent so each paw in `feet` ({leg: ankle position}) stands there.
    Legs not in `feet` keep their turns. Paws are kept flat along the body (or turned by
    `paw_turn[leg]`, a rotation in the cat's space).
    """
    out = {'y': p['y'], 'z': p['z'], 'rot': dict(p['rot'])}
    for leg, target in feet.items():
        pos, turn = fk(out)
        U, L, P = leg + 'U', leg + 'L', leg + 'P'
        par = PARENT[U]
        hip = pos[U]
        l1, l2 = (REST[L] - REST[U]).length, (REST[P] - REST[L]).length
        forward = turn[par] @ Vector((0, 0, 1))
        knee = knee_for(hip, target, l1, l2, forward * (-1 if leg[0] == 'f' else 1))
        d0 = turn[par] @ (REST[L] - REST[U])
        wU = d0.rotation_difference(knee - hip) @ turn[par]
        e0 = wU @ (REST[P] - REST[L])
        wL = e0.rotation_difference(target - knee) @ wU
        wP = (paw_turn or {}).get(leg, Quaternion())
        out['rot'][U] = turn[par].inverted() @ wU
        out['rot'][L] = wU.inverted() @ wL
        out['rot'][P] = wL.inverted() @ wP
    return out
