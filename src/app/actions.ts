// What the player's actions do: the five care buttons, petting, and how the game's own
// events (a scratch, play starting and ending) show up on screen.

import type { Game } from '../game';
import type { ActionKey } from '../hud';
import { t } from '../i18n';
import { platform } from '../platform';
import { BOWL, LITTER } from '../room';
import { sfx } from '../sound';
import { rand, type Ctx } from './context';
import type { Fx } from './fx';

export type Actions = ReturnType<typeof createActions>;

export function createActions(ctx: Ctx, effects: Fx) {
  const { game, room, cat, shared } = ctx;
  const { fx, headStage, hearts, bubble, sparkles, puffs, scratchFx, HAND, BROOM } = effects;

  let lastEv = '';
  /** Runs a game action and reports whether it actually happened (it emits its event). */
  function did(ev: string, run: () => void) { lastEv = ''; run(); return lastEv === ev; }

  function onAction(a: ActionKey) {
    sfx.unlock();
    let ok = true;
    switch (a) {
      case 'feed':
        ok = did('feed', () => game.feed());
        if (ok) {
          shared.bowlHold = performance.now() + 380;
          for (let i = 0; i < 10; i++) fx('<i></i>', bowlAt().x + rand(-20, 20), bowlAt().y - 8, 'kib', 700).style.animationDelay = `${i * 40}ms`;
          setTimeout(() => { room.bounceBowl(); cat.view3d?.bounceBowl(); }, 420);
          sfx.pour();
          // the drawn cat eats at once; the 3D one comes to the bowl when it is hungry (game.ts, feed)
          if (game.selfFeeding) { sfx.crunch(); setTimeout(() => bubble(t.say.yum), 1300); }
        }
        break;
      case 'clean':
        ok = did('clean', () => game.clean());
        if (ok) {
          const lt = litterAt();
          fx(BROOM, lt.x, lt.y, 'broom', 950);
          [120, 380, 640].forEach((t) => setTimeout(() => puffs(lt.x, lt.y - 6, 3), t));
          setTimeout(() => { sparkles(lt.x, lt.y - 12, 8); sfx.sparkle(); }, 820);
          sfx.sweep();
        }
        break;
      case 'light':
        game.toggleLight();
        sfx.click();
        if (game.s.care.asleep && !game.s.care.lightsOn) setTimeout(() => sfx.lullaby(), 350);
        break;
      case 'play':
        if (game.playing) game.stopPlay();
        else { ok = game.startPlay(); if (ok) sfx.whoosh(); }
        break;
      case 'pet':
        ok = petButton();
        break;
    }
    if (!ok) { ctx.hud.deny(a); sfx.deny(); } else platform.haptic('tap');
    game.save();
  }

  function petButton() {
    if (game.s.care.asleep) { ctx.hud.toast(t.toast.sleepingShh(game.s.cat.name)); return false; }
    if (game.playing) game.stopPlay();
    const h = headStage();
    fx(HAND, h.x, h.y - 30, 'hand', 1300);
    [0, 420, 840].forEach((t) => setTimeout(() => handlePet(game.pet(10)), t));
    return true;
  }

  let lastHeart = 0;
  function handlePet(r: ReturnType<Game['pet']>) {
    const now = performance.now();
    const gap = r === 'purr' ? 380 : r === 'warn' ? 950 : Infinity;
    if (now - lastHeart > gap) { hearts(1); sfx.pop(); lastHeart = now; }
  }

  // where the bowl and the litter box are on the stage: the 3D scene has its own floor plan
  const bowlAt = () => (cat.is3D ? cat.view3d!.stageOf('bowl') : BOWL);
  const litterAt = () => (cat.is3D ? cat.view3d!.stageOf('litter') : LITTER);

  let doing: string | undefined;          // what the cat was busy with, for when it ends
  game.on((ev) => {
    lastEv = ev;
    if (ev === 'scratch') { scratchFx(); cat.hiss(); setTimeout(() => sfx.meow('grumpy'), 180); }
    if (ev === 'activity') doing = game.activity?.kind;
    // done eating: it licks its lips
    if (ev === 'activity-end') { if (doing === 'eat') setTimeout(() => cat.lick(), 300); doing = undefined; }
    if (ev === 'play-start') {
      // the feather appears beside the cat, wherever it is in the room
      const at = cat.is3D ? cat.view3d!.catStage() : null;
      shared.toy = at ? { x: Math.min(380, at.x + 70), y: Math.max(160, at.y - 60) } : { x: 252, y: 420 };
      shared.combo = 0;
    }
    if (ev === 'play-end') { room.setToy(null); cat.view3d?.aimAt(null); }
    if (ev === 'wake') {
      if (game.activity?.kind === 'angry') { sfx.meow('grumpy'); cat.meow('grumpy'); }
      else setTimeout(() => cat.yawn(), 500);          // woken gently: a big yawn
    }
  });

  return { onAction, handlePet };
}
