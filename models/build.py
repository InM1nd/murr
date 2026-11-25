# Builds the game's prop models. Run through `npm run models` (scripts/models.mjs finds
# Blender), or directly:
#
#   blender -b --factory-startup -P models/build.py -- [name ...]
#
# Each prop is a module in models/props/ with a build() that returns its objects. For each
# one this bakes the crease shadows, writes public/models/props/<name>.glb and renders a
# picture to .shots/models/<name>.png to look at. No names = build everything.
# Spec: docs/specs/09-models.md.

import importlib
import os
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
sys.path[:0] = [HERE, os.path.join(HERE, 'props')]

import lib  # noqa: E402

MAX_TRIANGLES = 8000

wanted = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
names = wanted or sorted(f[:-3] for f in os.listdir(os.path.join(HERE, 'props')) if f.endswith('.py'))

failed = False
for name in names:
    started = time.time()
    lib.reset()
    objects = importlib.import_module(name).build()
    lib.bake_shadow(objects)
    tris = lib.triangles(objects)
    lib.export(os.path.join(ROOT, 'public', 'models', 'props', name + '.glb'), objects)
    lib.preview(os.path.join(ROOT, '.shots', 'models', name + '.png'), objects)
    over = tris > MAX_TRIANGLES
    failed = failed or over
    print(f'MODEL {name}: {tris} triangles{" — OVER the budget of " + str(MAX_TRIANGLES) if over else ""}, '
          f'parts {[o.name for o in objects]}, {time.time() - started:.1f} s')

sys.exit(1 if failed else 0)
