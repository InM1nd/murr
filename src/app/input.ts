// Touch and mouse in the room: the cat's eyes follow the pointer, the feather toy follows
// it while playing, strokes on the cat are petting, a quick tap gets its attention (touch.ts),
// and the gift is collected.

import { GIFT } from '../room';
import { sfx } from '../sound';
import type { Actions } from './actions';
import { rand, type Ctx } from './context';
import type { Fx } from './fx';
import type { CatLife } from './life';
import { createThings } from './things';
import { createTouch } from './touch';

export function initInput(ctx: Ctx, effects: Fx, actions: Actions, catLife: CatLife) {
  const { scene, game, room, cat, shared } = ctx;
  const { fx, hearts, sparkles, SPARK_V } = effects;
  const { handlePet } = actions;
  const touch = createTouch(ctx, effects, actions);
  const things = createThings(ctx, effects, actions, catLife);

  let lastTrail = 0;
  let petting = false;
  let petDist = 0;
  let lastPt: { x: number; y: number } | null = null;
  let down: { x: number; y: number; t: number } | null = null;

  scene.addEventListener('pointermove', (e) => {
    const now = performance.now();
    shared.lastPointer = now;
    const r = scene.getBoundingClientRect();
    room.setParallax(((e.clientX - r.left) / r.width) * 2 - 1, ((e.clientY - r.top) / r.height) * 2 - 1);
    if (game.playing) {
      const p = room.toStage(e.clientX, e.clientY);
      const d = Math.hypot(p.x - shared.toy.x, p.y - shared.toy.y);
      shared.toyVel = shared.toyVel * 0.6 + d * 0.4;
      shared.toy = { x: Math.max(10, Math.min(390, p.x)), y: Math.max(140, Math.min(600, p.y)) };
      if (d > 5 && now - lastTrail > 55) { lastTrail = now; fx(SPARK_V, shared.toy.x + rand(-6, 6), shared.toy.y + rand(8, 36), 'trail', 600); }
      return;
    }
    cat.lookAt(e.clientX, e.clientY);
    if (petting && lastPt) {
      petDist += Math.hypot(e.clientX - lastPt.x, e.clientY - lastPt.y) / room.scale;
      lastPt = { x: e.clientX, y: e.clientY };
    }
  });
  scene.addEventListener('pointerdown', (e) => {
    if (!game.playing) return;
    shared.toy = room.toStage(e.clientX, e.clientY);
  });
  cat.el.addEventListener('pointerdown', (e) => {
    if (game.playing) return;
    petting = true;
    lastPt = { x: e.clientX, y: e.clientY };
    down = { x: e.clientX, y: e.clientY, t: performance.now() };
  });
  window.addEventListener('pointerup', (e) => {
    // A quick tap on the cat (no stroke): it stops and looks at you, with Pet / Play / Hold over it (touch.ts).
    if (down && performance.now() - down.t < 280 && Math.hypot(e.clientX - down.x, e.clientY - down.y) < 10) touch.tap();
    petting = false; lastPt = null; down = null;
  });

  room.giftEl().addEventListener('click', () => {
    const isNew = !!game.s.gifts.pending && !game.s.gifts.found.includes(game.s.gifts.pending);
    const g = game.collectGift();
    if (!g) return;
    sparkles(GIFT.x, GIFT.y - 14, 9);
    sfx.chime();
    hearts(3);
    setTimeout(() => ctx.hud.showGift(g, isNew), 350);
  });

  // petting tick
  setInterval(() => {
    if (petting && petDist > 6) {
      const r = game.pet(Math.min(petDist * 0.07, 12));
      handlePet(r);
      if (r === 'purr' || r === 'warn') cat.stroke();
      petDist = 0;
    }
  }, 140);

  return { highlightThings: things.highlight };
}
