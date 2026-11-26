// The frame: advance the game, then make the room, the cat and the interface show its state.

import { GIFTS } from '../game';
import { timeOfDay } from '../hud';
import { t } from '../i18n';
import { platform } from '../platform';
import { SPOTS } from '../room';
import { sfx } from '../sound';
import { artUrl, catArt } from './art';
import { rand, type Ctx } from './context';
import type { Fx } from './fx';
import { createCatLife } from './life';
import { statusText } from './status';

export function startLoop(ctx: Ctx, effects: Fx) {
  const { game, room, cat, shared } = ctx;
  const { fx, puffs, updateEyeGlow } = effects;

  let last = performance.now();
  let hudAcc = 1000;
  let glance = { until: 0, next: 3000, x: 0, y: 0 };
  const catLife = createCatLife(ctx);

  function frame(now: number) {
    const dt = now - last;
    last = now;
    game.update(dt);

    const mood = game.mood;
    cat.set(mood, game.pose, game.twitchy);
    // the 3D cat lives on its own across its floor; the drawn one is moved about the stage by mood
    if (cat.is3D) catLife(now, mood);
    else {
      const spotName = mood === 'sleep' ? 'bed' : mood === 'eat' ? 'bowl' : game.playing ? 'play' : 'home';
      cat.place(SPOTS[spotName].x, SPOTS[spotName].y, SPOTS[spotName].s);
    }
    const clip = cat.is3D || ctx.catMode === 'svg' ? null : catArt(shared.art, mood);
    cat.setClip(clip);
    room.setArtCat(!!clip || cat.is3D);
    if (cat.view3d) cat.view3d.dark = !game.s.care.lightsOn;
    cat.update3D(dt / 1000, room.scale, 1);
    sfx.setPurr(mood === 'purr');

    const tod = timeOfDay();
    room.setTime(tod);
    room.setLights(game.s.care.lightsOn);
    room.setWeather(shared.weather);
    room.setInBed(mood === 'sleep');
    room.setBackground(artUrl(shared.art.room?.[tod] ?? shared.art.room?.day), !!shared.art.hideProceduralProps, tod === 'day' || !!shared.art.room?.[tod]);
    room.setBowl(now < shared.bowlHold ? 0 : game.s.care.bowl);
    room.setClean(game.s.care.stats.clean);
    room.setProps3D(cat.is3D);
    if (cat.is3D) {
      cat.view3d!.setBowl(now < shared.bowlHold ? 0 : game.s.care.bowl);
      cat.view3d!.setClean(game.s.care.stats.clean);
      cat.view3d!.furnish(game.s.room.slots);
      cat.view3d!.setLight(tod, game.s.care.lightsOn, shared.weather);
      cat.view3d!.setQuality(game.s.settings.quality);
    }
    room.setGift(game.s.gifts.pending ? GIFTS.find((g) => g.id === game.s.gifts.pending)?.emoji ?? '🎁' : null);
    updateEyeGlow(!game.s.care.lightsOn && !game.s.care.asleep && !clip && !cat.is3D);

    if (game.playing) {
      // Idle sway when the player isn't moving the feather.
      const idle = now - shared.lastPointer > 900;
      const p = idle ? { x: shared.toy.x + Math.sin(now / 300) * 14, y: shared.toy.y + Math.cos(now / 410) * 8 } : shared.toy;
      room.setToy(p);
      const c = room.toClient(p.x, p.y);
      cat.lookAt(c.x, c.y);
      // where the cat is on the stage and how big (k = 1 for the drawn cat, less for the 3D one further off)
      const at = cat.is3D ? cat.view3d!.catStage() : null;
      const here = at ? { x: at.x, y: at.y, k: at.unit / 136 } : { x: SPOTS.play.x, y: SPOTS.play.y, k: 1 };
      cat.view3d?.aimAt((p.x - here.x) / (160 * here.k));
      const near = Math.hypot(p.x - here.x, p.y - (here.y - 90 * here.k)) < 130 * Math.max(here.k, 0.8);
      if (near && shared.toyVel > 9 && game.pounce()) {
        cat.pounce(p.x < here.x ? -1 : 1);
        shared.combo = now - shared.lastPounceAt < 2600 ? shared.combo + 1 : 1;
        shared.lastPounceAt = now;
        fx(shared.combo > 1 ? `×${shared.combo}!` : t.say.plusPlay, p.x, p.y - 30, shared.combo > 1 ? 'pop shared.combo' : 'pop good', 1000);
        setTimeout(() => puffs(here.x, here.y - 4, 4), 380);
        sfx.boing();
        platform.haptic('tap');
      }
      shared.toyVel *= 0.9;
    } else if (now - shared.lastPointer > 2500) {
      // Nobody is touching the screen: the cat glances around on its own.
      if (now > glance.next) {
        const look = Math.random() < 0.55;
        glance = { until: now + rand(900, 1800), next: now + rand(3200, 6500), x: look ? rand(-1, 1) : 0, y: look ? rand(-0.5, 0.6) : 0 };
        cat.look(glance.x, glance.y);
        room.setParallax(0, 0);
      } else if (now > glance.until && (glance.x || glance.y)) {
        glance.x = glance.y = 0;
        cat.look(0, 0);
      }
    }

    hudAcc += dt;
    if (hudAcc > 200) { ctx.hud.update(statusText(game, mood), shared.weather); hudAcc = 0; }
    requestAnimationFrame(frame);
  }

  ctx.hud.update(statusText(game, game.mood), shared.weather);
  requestAnimationFrame(frame);
}
