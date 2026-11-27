# The face's moving parts (spec 10, stage B): where the mouth is, and the jaw that opens it.
#
# The mesh has no mouth inside, and the eyes are already drawn by the game's shader over the
# painted face; the open mouth is drawn the same way, at its place in the front picture. The
# jaw bone drops the chin and stretches the muzzle under the mouth, so the drawn opening grows
# with the skin it is drawn on, as a plush toy's painted mouth would.
#
#   find_mouth  — the mouth in the front picture: under the pink nose a dark line runs down the
#                 middle (the philtrum) to where the lips part, and from there the two lip arcs
#                 run out to the corners;
#   jaw_weights — the points that follow the jaw: under the mouth line, at the front of the head,
#                 within the mouth's width, fading out towards the cheeks and the throat.
#
# Game space: x to the cat's left, y up, z towards the nose. Blender: x, -z, y.

import json

import numpy as np

from paint import INFO, sample, sstep

# what the mouth looked like when it was first measured by eye, if finding it fails
MOUTH = {'u': 0.505, 'v': 0.424, 'half': 0.055, 'dip': 0.013}


def find_mouth(img, eyes):
    """
    The mouth in the front picture (u across, v down, both 0..1): where the lips part under the
    philtrum (u, v), how far the corners are from it (half) and how far the lip arcs dip below
    it halfway out (dip). None if no nose is found under the eyes.
    """
    u0 = (eyes[0]['u'] + eyes[1]['u']) / 2
    ve = (eyes[0]['v'] + eyes[1]['v']) / 2
    vs = np.linspace(ve, ve + 0.2, 801)
    step = vs[1] - vs[0]

    def darkest(us, vrows):
        """For each row: the darkest luminance across the given columns."""
        uu, vv = np.meshgrid(us, vrows)
        c = sample(img, uu.ravel(), vv.ravel()).reshape(len(vrows), len(us), 3)
        return c.mean(axis=2).min(axis=1)

    centre = sample(img, np.full_like(vs, u0), vs)
    pink = (centre[:, 0] - centre[:, 1] > 0.15) & (centre[:, 0] > 0.6)
    idx = np.nonzero(pink)[0]
    if not len(idx):
        return None
    end = idx[0]
    while end + 1 < len(pink) and pink[end + 1]:
        end += 1
    # the philtrum: dark down the middle (a pixel or two wide, so take the darkest of a few columns)
    lum = darkest(np.linspace(u0 - 0.006, u0 + 0.006, 7), vs)
    dark = lum < 0.6
    k = end + 1
    while k < len(dark) and not dark[k] and vs[k] < vs[end] + 0.02:
        k += 1
    gap = 0
    j = k
    while j + 1 < len(dark) and gap <= 3:
        j += 1
        gap = 0 if dark[j] else gap + 1
    junction = vs[j - gap]
    # the lip arcs: for each step out from the middle, the darkest row just under the junction
    rows = np.linspace(junction - 0.01, junction + 0.035, 46)
    half, lows = 0.0, []
    for du in np.linspace(0.008, 0.1, 47):
        both = np.maximum(darkest([u0 - du], rows), darkest([u0 + du], rows))
        if both.min() > 0.65:
            break
        half = du
        lows.append((du, rows[int(np.argmin(both))]))
    if half < 0.02:
        return None
    # how low the arcs run halfway out to the corners
    dip = min(lows, key=lambda r: abs(r[0] - half / 2))[1] - junction
    return {'u': round(float(u0), 5), 'v': round(float(junction), 5), 'half': round(float(half), 5), 'dip': round(float(max(dip, step)), 5)}


def mouth_of(pics):
    """The mouth found in the front picture, or the measured one. Returns (mouth, how it was got)."""
    eyes = json.load(open(INFO))['views']['front'].get('eyes')
    found = find_mouth(pics.img['front'], eyes) if eyes else None
    return (found, 'found in the front picture') if found else (dict(MOUTH), 'not found, the measured one used')


def mouth_3d(pics, mouth, cat):
    """Where the mouth is on the cat (game space): its height, the face's front there, its half-width."""
    fu, fs, fv = pics.F
    y = (fv - mouth['v']) / fs
    half = mouth['half'] / fs
    zs = [-v.co.y for v in cat.data.vertices if abs(v.co.x) < 0.03 and abs(v.co.z - y) < 0.03]
    return {'y': y, 'z': max(zs), 'half': half}


def jaw_weights(cat, m3):
    """
    How much each point follows the jaw (0..1). Under the mouth line (from just below it), at the
    front of the head, within the mouth's width; fading out towards the cheeks and down the throat.
    """
    y, z, half = m3['y'], m3['z'], m3['half']
    out = np.zeros(len(cat.data.vertices), np.float32)
    for v in cat.data.vertices:
        gx, gy, gz = v.co.x, v.co.z, -v.co.y
        below = y - gy
        if below <= 0 or below > 0.32 or gz < z - 0.34:
            continue
        w = (sstep(0.0, 0.03, below) * (1 - sstep(0.2, 0.32, below))
             * sstep(z - 0.34, z - 0.16, gz) * (1 - sstep(half * 1.4, half * 2.4, abs(gx))))
        out[v.index] = float(w)
    return out
