// Things that happen by the clock rather than by the frame: once a second the cat may
// meow, yawn or blink, the game is saved now and then, the weather is looked up again.

import { MOODS } from '../data/care';
import { t } from '../i18n';
import { platform } from '../platform';
import { sfx } from '../sound';
import type { Ctx } from './context';
import type { Fx } from './fx';
import { weather } from './weather';

export function initAmbient(ctx: Ctx, effects: Fx) {
  const { game, cat, shared } = ctx;
  const { fx, headStage, bubble } = effects;

  let tick = 0;
  setInterval(() => {
    tick++;
    const m = game.mood;
    if (m === 'sleep' && tick % 2 === 0) {
      const h = headStage();
      fx(tick % 4 ? 'z' : 'Z', h.x + 28, h.y - 18, 'zzz', 2600);
    }
    if (m === 'hungry' && tick % 6 === 0) { cat.meow('beg'); bubble(t.say.meow); sfx.meow('beg'); }
    if (m === 'angry' && !game.activity && tick % 8 === 0) {
      const yuck = game.s.care.stats.clean < MOODS.dirtyBelow;
      bubble(yuck ? t.say.litterYuck : t.say.hissSoft);
      if (!yuck) cat.hiss();
    }
    if (m === 'play' && !game.playing && tick % 9 === 0) { bubble(t.say.letsPlay); cat.meow('happy'); sfx.meow('happy'); }
    if (m === 'sleepy' && tick % 10 === 0) { bubble(t.say.yawn); cat.yawn(); }
    // "Cat kiss": a slow blink for people the cat trusts.
    if (m === 'calm' && game.s.care.trust > MOODS.blinkTrust && tick % 13 === 0 && Math.random() < 0.7) cat.slowBlink();
    // now and then a calm cat forgets the tip of its tongue out
    if (m === 'calm' && tick % 23 === 0 && Math.random() < 0.35) cat.blep();
    if (tick % 5 === 0) game.save();
    if (tick % 30 === 0) shared.weather = weather(ctx.params.get('weather'));
    sfx.rain(shared.weather === 'rain' && !document.hidden);
  }, 1000);

  platform.onPause(() => { game.saveNow(); sfx.rain(false); sfx.setPurr(false); });
}
