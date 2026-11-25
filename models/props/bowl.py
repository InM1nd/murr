# The food bowl: a low, thick-rimmed felt bowl with a coral band and a paw print on the
# side that faces the player. The kibble is a separate object named "food", so the game
# can lower and hide it as the cat eats.

import math

import lib

RADIUS, HEIGHT = 0.30, 0.2


def build():
    cream = lib.material('felt:cream', '#f7ecdc')
    coral = lib.material('felt:coral', '#e9875c')

    # the outline of half the bowl, from the middle of the base out, up the outside,
    # over the rounded rim and down the inside to the middle of the bottom
    profile = [
        (0.0, 0.0), (0.200, 0.0), (0.222, 0.006), (0.236, 0.022),
        (0.252, 0.062), (0.272, 0.118), (0.288, 0.160),          # the coral band is between these three
        (0.299, 0.178), (0.302, 0.190), (0.297, 0.199), (0.286, 0.202), (0.275, 0.199), (0.268, 0.190),
        (0.262, 0.172), (0.248, 0.130), (0.229, 0.086), (0.204, 0.058), (0.150, 0.044), (0.0, 0.040),
    ]
    body = lib.lathe('bowl-body', profile, [cream, coral], slot_of=lambda i: 1 if i in (4, 5) else 0)

    # paw print pressed onto the band: one big pad and four toes, on the player's side
    def on_wall(z, along, bulge):
        """A point on the outside wall at height z, `along` units sideways from the middle of the front."""
        (r0, z0), (r1, z1) = (0.252, 0.062), (0.288, 0.160)
        r = r0 + (r1 - r0) * (z - z0) / (z1 - z0) + bulge
        a = -math.pi / 2 + along / r
        return (r * math.cos(a), r * math.sin(a), z), a
    pads = []
    for z, along, size in [(0.094, 0.0, 0.034), (0.137, -0.050, 0.014), (0.148, -0.018, 0.015), (0.148, 0.018, 0.015), (0.137, 0.050, 0.014)]:
        at, a = on_wall(z, along, 0.001)
        pads.append(lib.blob('pad', size, (1.0, 0.42, 0.85 if size > 0.02 else 1.1), [cream], at=at, spin=(0, 0, a + math.pi / 2)))
    bowl = lib.join('bowl', [body] + pads)

    # the kibble: a low heap with biscuits lying on it
    browns = [lib.material('felt:kibble-a', '#9a6238'), lib.material('felt:kibble-b', '#7f4d2b'), lib.material('felt:kibble-c', '#b0764a')]
    heap_profile = [(0.0, 0.150), (0.070, 0.147), (0.130, 0.137), (0.185, 0.118), (0.222, 0.094), (0.226, 0.070)]
    heap = lib.lathe('heap', heap_profile, [browns[1]], segments=32)
    def heap_z(r):
        for (r0, z0), (r1, z1) in zip(heap_profile, heap_profile[1:]):
            if r <= r1:
                return z0 + (z1 - z0) * (r - r0) / (r1 - r0)
        return heap_profile[-1][1]
    rnd = lib.rng(3)
    bits = []
    for i in range(44):
        r, a = math.sqrt(rnd.random()) * 0.205, rnd.random() * math.tau
        bits.append(lib.blob('bit', 0.03, (1.0, 1.0, 0.62), [browns[i % 3]],
                             at=(r * math.cos(a), r * math.sin(a), heap_z(r) + 0.008),
                             spin=(rnd.uniform(-0.5, 0.5), rnd.uniform(-0.5, 0.5), rnd.random() * math.tau)))
    food = lib.join('food', [heap] + bits)

    return [bowl, food]
