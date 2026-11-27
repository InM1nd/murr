# The cat's animation clips (issue #66, A.4): which clips there are, and keying them onto the
# skeleton of rig.py, one glTF animation per clip in cat.glb. The poses and motions themselves
# are in poses.py (tables of bone turns) and moves.py (motions with the paws kept on the floor
# by the leg rules of kinematics.py).

import math

import bpy
from mathutils import Quaternion, Vector

import kinematics
import moves
import poses
from poses import ANGRY, BELLY, BOW, EAT, LIE, LOAF, SIDE, SIT, SLEEP, SQUAT, STAND, WATCH, beg, groom, scratch, stretch

FPS = 30

# name → a still pose, or (frames, pose function of the phase 0..2π) for a cycle, or
# (frames, pose function of t 0..1, 't') for a clip that goes through a sequence once
# (the game restarts it when the cat takes it up, and holds the jump where it wants it)
CLIPS = {
    'stand': STAND, 'sit': SIT, 'lie': LIE, 'eat': EAT, 'bow': BOW, 'angry': ANGRY,
    'sleep': SLEEP, 'watch': WATCH, 'loaf': LOAF, 'side': SIDE, 'belly': BELLY, 'squat': SQUAT,
    'walk': (moves.WALK_FRAMES, moves.walk), 'sneak': (moves.SNEAK_FRAMES, moves.sneak), 'trot': (moves.TROT_FRAMES, moves.trot),
    'run': (moves.RUN_FRAMES, moves.run), 'groom': (36, groom), 'beg': (60, beg), 'scratch': (16, scratch),
    'stretch': (81, stretch, 't'), 'jump': (moves.JUMP_FRAMES, moves.jump, 't'),
    **{name: (frames, fn, 't') for name, (frames, fn) in moves.TRANSITIONS.items()},
    **{name: (frames, fn, 't') for name, (frames, fn, _) in moves.ONCE.items()},
}

# for the pictures: which frames of each clip to show (the first is clip-<name>-*, then clip-<name>2-*, …)
SHOW = {'walk': [4, 9], 'earscratch': [24], 'dig': [6], 'bat': [12], 'roll': [20], 'sneak': [7], 'trot': [3], 'run': [3, 8], 'groom': [6], 'beg': [15], 'scratch': [4], 'jump': [5, 8, 12, 16], 'stretch': [25, 58],
        'sitdown': [10], 'standup': [8], 'liedown': [14], 'getup': [10], 'sit2lie': [12], 'lie2sit': [12], 'curlup': [16, 32], 'uncurl': [10, 22]}

# what the game needs to know about the clips (written to cat.json): the speed each gait was made for,
# and the share of the jump the cat is off the floor (the game moves it sideways only then)
INFO = {'walk': {'speed': moves.WALK_SPEED}, 'sneak': {'speed': moves.SNEAK_SPEED}, 'trot': {'speed': moves.TROT_SPEED},
        'run': {'speed': moves.RUN_SPEED}, 'jump': {'air': moves.JUMP_AIR}}


def frames_to_show(name):
    return SHOW.get(name, [0])


def key_pose(arm, p, frame):
    """Set every bone to the pose (unnamed bones at rest) and key them all at `frame`."""
    for pb in arm.pose.bones:
        pb.rotation_mode = 'QUATERNION'
        pb.rotation_quaternion = p['rot'].get(pb.name, Quaternion())
        pb.location = Vector((0, p['y'], p['z'])) if pb.name == 'root' else Vector()
        pb.keyframe_insert('rotation_quaternion', frame=frame)
        pb.keyframe_insert('location', frame=frame)


def add_all(arm):
    """Key every clip into an action of its own. Returns a line for the build log."""
    bpy.context.scene.render.fps = FPS
    kinematics.load(arm)                  # the rest skeleton the leg rules of moves.py work on
    poses.plant(kinematics)               # the standing poses' paws on the floor
    arm.animation_data_create()
    made = []
    for name, spec in CLIPS.items():
        act = bpy.data.actions.new(name)
        act.use_fake_user = True
        arm.animation_data.action = act
        if isinstance(spec, dict):
            key_pose(arm, spec, 0)
        else:
            frames, fn = spec[0], spec[1]
            once = len(spec) > 2
            for f in range(frames + 1):
                key_pose(arm, fn(f / frames if once else 2 * math.pi * f / frames), f)
        made.append(name)
    arm.animation_data.action = None
    reset(arm)
    return (f'{len(made)} clips: ' + ', '.join(made) + '\nCAT paws above the floor in still poses: ' + paws_report()
            + '\nCAT paws that are down miss their spot by at most (cm of a 1-unit cat): '
            + ', '.join(f'{g} {m * 100:.1f}' for g, m in moves.MISS.items()))


def paws_report():
    """For each still pose: how far each paw's ankle is above (+) or below (-) where it stands on the floor, in cm of a 1-unit cat."""
    floor = kinematics.ankle_height()
    out = []
    for name, spec in CLIPS.items():
        if isinstance(spec, dict):
            at = kinematics.paws(spec)
            out.append(name + ' ' + ' '.join(f'{(at[leg].y - floor) * 100:+.0f}' for leg in kinematics.LEGS))
    return ', '.join(out)


def show(arm, name, frame):
    """Put the armature in a frame of a clip (for the pictures)."""
    arm.animation_data.action = bpy.data.actions[name]
    bpy.context.scene.frame_set(frame)


def reset(arm):
    arm.animation_data.action = None
    for pb in arm.pose.bones:
        pb.rotation_quaternion = Quaternion()
        pb.location = Vector()
