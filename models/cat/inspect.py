# Looks at the cat's mesh the way a sculptor would: no colour, plain clay, one light,
# from every side. Photographs the mesh exactly as it came from the generator; the
# pictures (.shots/cat/raw-*.png) are what the defect list in issue #74 was written from.
#
#   blender -b --factory-startup -P models/cat/inspect.py
#
# (A first idea — rebuilding the whole surface at an even density — was tried here and
# rejected: it removes the whiskers but blurs the eyes, nose and mouth. The repairs are
# local instead: models/cat/repair.py.)

import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import common  # noqa: E402

scene, cam, sun = common.setup()
raw = common.load_cat()
size = [max(v.co[i] for v in raw.data.vertices) - min(v.co[i] for v in raw.data.vertices) for i in range(3)]
print(f'CAT raw: {len(raw.data.polygons)} faces, size x {size[0]:.2f} y {size[1]:.2f} z {size[2]:.2f}')
common.shoot(scene, cam, sun, raw, 'raw')
print('CAT pictures in', common.SHOTS)
