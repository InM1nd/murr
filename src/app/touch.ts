// Touching the cat itself (spec 02, "Что делает игрок"): a tap makes it stop, turn and meow,
// with three bubbles over it for a few seconds — Pet, Play, Hold; "Hold" picks it up into the
// close-up, which is left by the button, a swipe down, or the host's Back (Telegram).
// Stroking stays in input.ts; the rules (when it refuses) are in game.ts.

import { TOUCH } from '../data/care';
import { t } from '../i18n';
import { platform } from '../platform';
import { sfx } from '../sound';
import type { Actions } from './actions';
import { pick, type Ctx } from './context';
import type { Fx } from './fx';

/**
 * A swipe down that leaves the close-up: at least `dist` stage px, mostly downwards, within `ms`.
 * (Close up, the cat fills the screen, so the swipe may start on it; a stroke is shorter, slower
 * or goes across.)
 */
const SWIPE = { dist: 120, ms: 600 };

export type Touch = ReturnType<typeof createTouch>;

export function createTouch(ctx: Ctx, effects: Fx, actions: Actions) {
  const { app, scene, game, room, cat } = ctx;
  const { fx, headStage, bubble } = effects;
  let choices: HTMLElement | null = null, choicesTimer = 0;
  let letGo: HTMLButtonElement | null = null;

  function closeChoices() {
    clearTimeout(choicesTimer);
    choices?.remove();
    choices = null;
  }

  /** The three bubbles over the cat's head; they go after a while, or when one is chosen. */
  function showChoices() {
    closeChoices();
    const h = headStage();
    const box = document.createElement('div');
    box.className = 'fx-item choices';
    box.style.left = `${Math.max(120, Math.min(280, h.x))}px`;
    box.style.top = `${Math.max(90, h.y - 105)}px`;           // above the meow bubble
    for (const [key, label] of [['pet', t.touch.pet], ['play', t.touch.play], ['hold', t.touch.hold]] as const) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = `choice choice-${key}`;
      b.textContent = label;
      b.addEventListener('pointerdown', (e) => e.stopPropagation());
      b.addEventListener('click', (e) => {
        e.stopPropagation();
        closeChoices();
        if (key === 'hold') hold();
        else actions.onAction(key);
      });
      box.appendChild(b);
    }
    room.fx.appendChild(box);
    choices = box;
    choicesTimer = window.setTimeout(closeChoices, TOUCH.attendMs);
  }

  /** A quick tap on the cat. */
  function tap() {
    if (game.s.care.asleep) {
      const h = headStage();
      fx('z', h.x + 26, h.y - 16, 'zzz', 2600);
      return;
    }
    cat.boop();
    if (game.activity?.kind === 'angry') { sfx.meow('grumpy'); cat.hiss(); bubble(t.say.hiss); return; }
    const kind = Math.random() < 0.5 ? 'short' : 'happy';
    sfx.meow(kind); cat.meow(kind);
    if (game.held) { bubble(pick(t.say.meows)); return; }       // already in your arms: just a happy meow
    if (!game.attend()) return;
    cat.tilt();                                                   // what is it? the head goes over
    bubble(pick(t.say.meows));
    showChoices();
  }

  // ---------- in arms ----------
  function hold() {
    sfx.unlock();
    if (!game.hold()) { sfx.deny(); return; }
    platform.haptic('tap');
    cat.view3d?.setCloseUp(true);
    letGo = document.createElement('button');
    letGo.type = 'button';
    letGo.className = 'let-go glass';
    letGo.textContent = t.touch.letGo;
    letGo.addEventListener('click', release);
    app.appendChild(letGo);
    platform.back(release);
  }
  function release() {
    if (!game.held && !letGo) return;
    game.release();
    cat.view3d?.setCloseUp(false);
    letGo?.remove();
    letGo = null;
    platform.back(null);
  }

  // a quick, long swipe down puts it down
  let swipe: { x: number; y: number; t: number } | null = null;
  scene.addEventListener('pointerdown', (e) => {
    swipe = game.held ? { ...room.toStage(e.clientX, e.clientY), t: performance.now() } : null;
  });
  window.addEventListener('pointerup', (e) => {
    if (!swipe) return;
    const p = room.toStage(e.clientX, e.clientY), dy = p.y - swipe.y, dx = Math.abs(p.x - swipe.x);
    const quick = performance.now() - swipe.t < SWIPE.ms;
    swipe = null;
    if (quick && dy > SWIPE.dist && dx < dy * 0.5) release();
  });

  // the cat leaves your arms when the game takes it: it scratched, fell asleep (lights off), went to eat
  game.on((ev) => {
    if (ev === 'scratch' || ev === 'sleep' || ev === 'feed' || ev === 'reset' || ev === 'play-start') release();
    if (ev === 'activity' && game.activity?.kind !== 'attend') closeChoices();
    if (ev === 'play-start' || ev === 'scratch' || ev === 'sleep' || ev === 'feed' || ev === 'hold') closeChoices();
  });

  return { tap, hold, release };
}
