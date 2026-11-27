// Care by touching things in the room (spec 02, "Что делает игрок"): a tap on the bowl feeds,
// on the litter box cleans, on the lamp switches the light, on the bed sends the cat to sleep,
// on the floor calls the cat ("кис-кис"). The care buttons stay as a duplicate. The touch
// areas (at least 56×56 stage px) are worked out by the 3D view; on the very first launch they
// are shown once with soft rings. Only with the 3D room: the drawn fallback keeps the buttons.

import { t } from '../i18n';
import { sfx } from '../sound';
import type { Actions } from './actions';
import type { Ctx } from './context';
import type { Fx } from './fx';
import type { CatLife } from './life';

/** A tap: short and nearly still (ms, client px). */
const TAP = { ms: 320, move: 12 };
/** Elements that handle their own touches: a tap on them is not a tap on the room. */
const OWN = '.cat, button, .choices, dialog, .let-go';

export function createThings(ctx: Ctx, effects: Fx, actions: Actions, catLife: CatLife) {
  const { scene, game, room, cat } = ctx;
  const { fx, bubble } = effects;
  let down: { x: number; y: number; t: number; mine: boolean } | null = null;

  scene.addEventListener('pointerdown', (e) => {
    const el = e.target as Element;
    down = { x: e.clientX, y: e.clientY, t: performance.now(), mine: !el.closest(OWN) && !room.giftEl().contains(el) };
  });
  window.addEventListener('pointerup', (e) => {
    const d = down;
    down = null;
    if (!d || !d.mine || !cat.is3D || game.playing || game.held) return;
    if (performance.now() - d.t > TAP.ms || Math.hypot(e.clientX - d.x, e.clientY - d.y) > TAP.move) return;
    tapRoom(e.clientX, e.clientY);
  });

  function tapRoom(cx: number, cy: number) {
    const view = cat.view3d!, p = room.toStage(cx, cy);
    const thing = view.thingAt(p.x, p.y);
    if (thing === 'bowl') return actions.onAction('feed');
    if (thing === 'litter') return actions.onAction('clean');
    if (thing === 'lamp') return actions.onAction('light');
    if (thing === 'bed') return toBed();
    const floor = view.tappedFloor(p.x, p.y);
    if (floor) call(p, floor, cx, cy);
  }

  function toBed() {
    sfx.unlock();
    const r = catLife.toBed();
    if (r === 'goes') bubble(t.say.yawn);
    else if (r === 'not-tired') { ctx.hud.toast(t.toast.notTired(game.s.cat.name)); sfx.deny(); }
  }

  /** "Кис-кис": a ripple where the finger was; the cat looks there, and comes if it obeys. */
  function call(p: { x: number; y: number }, floor: { x: number; z: number }, cx: number, cy: number) {
    sfx.unlock();
    fx('<i></i>', p.x, p.y, 'tap-ripple', 700);
    if (game.s.care.asleep) return;
    cat.lookAt(cx, cy);
    if (catLife.call(floor)) { sfx.meow('short'); cat.meow('short'); return; }
    cat.tilt();                           // heard it, not coming: just the head goes over
    if (game.busy) return;
    bubble(game.mood === 'angry' ? t.say.hissSoft : t.say.ignores);
  }

  return {
    /** Once, on the first launch: soft rings over the things that can be tapped. */
    highlight() {
      if (!cat.is3D) return;
      cat.view3d!.thingSpots().forEach((s, i) => {
        fx('<i></i>', s.x, s.y, 'tap-ring', 3200).style.animationDelay = `${i * 180}ms`;
      });
    },
  };
}
