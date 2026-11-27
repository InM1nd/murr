// Ties the cat's own life (src/cat/activity.ts) to the running game and the 3D cat: every
// frame it tells the brain what the world looks like, and while the game itself drives the
// cat (asleep, eating after a feed, chasing the feather) it sends the cat where that happens.
// With ?debug it shows what the cat is doing and why, and gives `brain.force(id)` in the console.

import type { ActivityId } from '../data/activities';
import { TOUCH } from '../data/care';
import type { Mood } from '../game';
import { timeOfDay } from '../hud';
import { createLife, type ActLook, type World } from '../cat/activity';
import type { Cat3DView } from '../cat3dview';
import type { Pt } from '../scene/nav';
import { spotAt, type Spot } from '../scene/slots';
import type { Ctx } from './context';

const FACING_YOU: ActLook = { pose: 'sit', yaw: 0, tail: 0.4 };
/**
 * Going after the feather, in cat units: the floor under it is taken this far (stage px) below
 * the drawn tip; the cat stops this short of it, does not bother when nearer than `near`, and
 * only changes course when the feather has moved on by `retarget`. Nearer than `stalk` it creeps
 * up on it; further than `run` it runs; in between it trots.
 */
const CHASE = { belowToy: 40, stopShort: 0.75, near: 1.1, retarget: 0.35, stalk: 2.0, run: 3.5 };

export function createCatLife(ctx: Ctx) {
  const { game, cat, shared } = ctx;
  const life = createLife(Math.random);
  let begun = false, wasBusy = false, labelAt = 0, paused = false;
  const label = ctx.params.has('debug') ? debugLabel() : null;

  if (label) {
    Object.assign(window, {
      brain: {
        /** Take up an activity now: brain.force('sunnap'). */
        force: (id: ActivityId) => (cat.is3D ? life.force(id, performance.now(), cat.view3d!, game) : false),
        state: () => life.state(),
        /** Stop (or restart) the cat's own choices, to pose it by hand: brain.pause(), then cat.view3d.act({ pose: 'lie' }). */
        pause: (on = true) => { paused = on; },
      },
    });
  }

  /**
   * Playing: the cat goes after the feather wherever it is in the room, stopping a pounce short
   * of the floor under it; once near, it turns to it and pounces (app/loop.ts).
   */
  let chaseTo: Pt | null = null;
  function chase(body: Cat3DView) {
    const under = body.floorAt(shared.toy.x, shared.toy.y + CHASE.belowToy);
    const at = body.at, d = Math.hypot(under.x - at.x, under.z - at.z);
    if (d < CHASE.near) return;
    const to = { x: under.x + ((at.x - under.x) / d) * CHASE.stopShort, z: under.z + ((at.z - under.z) / d) * CHASE.stopShort };
    if (chaseTo && Math.hypot(to.x - chaseTo.x, to.z - chaseTo.z) < CHASE.retarget) return;
    chaseTo = to;
    // close to it, it stalks low and slow; further off it trots, a long way off it runs
    body.goTo(to, d < CHASE.stalk ? 'sneak' : d > CHASE.run ? 'run' : 'trot');
  }

  function world(): World {
    const care = game.s.care, tod = timeOfDay();
    return {
      stats: care.stats, asleep: care.asleep, lightsOn: care.lightsOn, bowl: care.bowl, eating: game.activity?.kind === 'eat', trust: care.trust,
      tod, sunny: tod === 'day' && shared.weather !== 'rain', slots: game.s.room.slots,
    };
  }

  // a filled bowl is news: a hungry cat should go to it now, not after whatever it is doing
  game.on((ev) => { if (ev === 'feed') life.nudge(); });

  /** Called every frame while the 3D cat is on screen. */
  function frame(now: number, mood: Mood) {
    const body = cat.view3d!;
    if (!begun) {
      begun = true;
      game.selfFeeding = false;          // from now on the cat walks to the bowl itself
      life.begin(world(), game.awayHours, now, body, game);
    }
    if (!paused) life.update(now, world(), game, body);

    if (game.busy) {
      // the game drives the cat: to its bed, to the bowl, after the feather; stroked, tapped, held or cross, it stays put
      if (game.playing) chase(body);
      else {
        const spot: Spot | null = mood === 'sleep' ? 'bed' : mood === 'eat' ? 'bowl' : null;
        if (spot) body.goTo(spotAt(spot));
        else if (!wasBusy) body.stop();
      }
      // tapped or in arms: it sits and looks at you
      if (game.held || game.activity?.kind === 'attend') body.act(FACING_YOU);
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
  }

  return {
    frame,
    /** "Кис-кис" at a point of the floor: comes if the game says it obeys. True if it does. */
    call(p: Pt): boolean {
      if (!cat.is3D || !game.answersCall()) return false;
      return life.come(p, performance.now(), cat.view3d!, game);
    },
    /** Sent to bed by a tap on it: goes and falls asleep, if it is tired enough. */
    toBed(): 'goes' | 'not-tired' | 'no' {
      if (!cat.is3D || game.s.care.asleep || game.busy) return 'no';
      if (game.s.care.stats.rest >= TOUCH.bedBelow) return 'not-tired';
      return life.force('sleep', performance.now(), cat.view3d!, game) ? 'goes' : 'no';
    },
  };
}

export type CatLife = ReturnType<typeof createCatLife>;

function debugLabel(): HTMLElement {
  const el = document.createElement('pre');
  Object.assign(el.style, {
    position: 'fixed', left: '0', top: '0', zIndex: '50', margin: '0', padding: '3px 6px', pointerEvents: 'none',
    font: '11px/1.3 ui-monospace, monospace', color: '#3b2414', background: 'rgba(255, 248, 238, 0.85)', borderRadius: '6px',
  });
  document.body.appendChild(el);
  return el;
}
