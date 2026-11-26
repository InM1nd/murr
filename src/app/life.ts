// Ties the cat's own life (src/cat/activity.ts) to the running game and the 3D cat: every
// frame it tells the brain what the world looks like, and while the game itself drives the
// cat (asleep, eating after a feed, chasing the feather) it sends the cat where that happens.
// With ?debug it shows what the cat is doing and why, and gives `brain.force(id)` in the console.

import type { ActivityId } from '../data/activities';
import type { Mood } from '../game';
import { timeOfDay } from '../hud';
import { createLife, type World } from '../cat/activity';
import { spotAt, type Spot } from '../scene/slots';
import type { Ctx } from './context';

export function createCatLife(ctx: Ctx) {
  const { game, cat, shared } = ctx;
  const life = createLife(Math.random);
  let begun = false, wasBusy = false, labelAt = 0;
  const label = ctx.params.has('debug') ? debugLabel() : null;

  if (label) {
    Object.assign(window, {
      brain: {
        /** Take up an activity now: brain.force('sunnap'). */
        force: (id: ActivityId) => (cat.is3D ? life.force(id, performance.now(), cat.view3d!, game) : false),
        state: () => life.state(),
      },
    });
  }

  function world(): World {
    const care = game.s.care, tod = timeOfDay();
    return {
      stats: care.stats, asleep: care.asleep, lightsOn: care.lightsOn, bowl: care.bowl, eating: game.activity?.kind === 'eat',
      tod, sunny: tod === 'day' && shared.weather !== 'rain', slots: game.s.room.slots,
    };
  }

  /** Called every frame while the 3D cat is on screen. */
  return function frame(now: number, mood: Mood) {
    const body = cat.view3d!;
    if (!begun) { begun = true; life.begin(world(), game.awayHours, now, body, game); }
    life.update(now, world(), game, body);

    if (game.busy) {
      // the game drives the cat: to its bed, to the bowl, to where the feather is; stroked or cross, it stays put
      const spot: Spot | null = mood === 'sleep' ? 'bed' : mood === 'eat' ? 'bowl' : game.playing ? 'play' : null;
      if (spot) body.goTo(spotAt(spot));
      else if (!wasBusy) body.stop();
    }
    wasBusy = game.busy;

    if (label && now - labelAt > 200) {
      labelAt = now;
      const s = life.state(), h = body.headClient();
      label.textContent = game.busy
        ? `game: ${mood}`
        : `${s.id ?? '—'} · ${s.phase ?? ''}\n` + s.scores.slice(0, 3).map((c) => `${c.id} ${c.score.toFixed(2)}`).join('\n');
      label.style.transform = `translate(${Math.round(h.x)}px, ${Math.round(h.y - h.r * 2.4)}px) translate(-50%, -100%)`;
    }
  };
}

function debugLabel(): HTMLElement {
  const el = document.createElement('pre');
  Object.assign(el.style, {
    position: 'fixed', left: '0', top: '0', zIndex: '50', margin: '0', padding: '3px 6px', pointerEvents: 'none',
    font: '11px/1.3 ui-monospace, monospace', color: '#3b2414', background: 'rgba(255, 248, 238, 0.85)', borderRadius: '6px',
  });
  document.body.appendChild(el);
  return el;
}
