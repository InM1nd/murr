// Touch and mouse in the room: the cat's eyes follow the pointer, the feather toy follows
// it while playing, strokes on the cat are petting, a quick tap is a boop, and the gift is collected.

import { t } from '../i18n';
import { GIFT } from '../room';
import { sfx } from '../sound';
import type { Actions } from './actions';
import { pick, rand, type Ctx } from './context';
import type { Fx } from './fx';

export function initInput(ctx: Ctx, effects: Fx, actions: Actions) {
  const { scene, game, room, cat, shared } = ctx;
  const { fx, headStage, hearts, bubble, sparkles, SPARK_V } = effects;
  const { handlePet } = actions;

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
    // A quick tap on the cat (no stroke) is a boop.
    if (down && performance.now() - down.t < 280 && Math.hypot(e.clientX - down.x, e.clientY - down.y) < 10) boop();
    petting = false; lastPt = null; down = null;
  });

  function boop() {
    if (game.s.care.asleep) {
      const h = headStage();
      fx('z', h.x + 26, h.y - 16, 'zzz', 2600);
      return;
    }
    cat.boop();
    if (game.activity?.kind === 'angry') { sfx.meow('grumpy'); bubble(t.say.hiss); return; }
    sfx.meow(Math.random() < 0.5 ? 'short' : 'happy');
    bubble(pick(t.say.meows));
    handlePet(game.pet(3));
  }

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
      handlePet(game.pet(Math.min(petDist * 0.07, 12)));
      petDist = 0;
    }
  }, 140);
}
