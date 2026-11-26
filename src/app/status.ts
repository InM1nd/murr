// The short phrase after the cat's name in the top bar: what it is up to right now.

import type { Game, Mood } from '../game';
import { t } from '../i18n';

export function statusText(game: Game, m: Mood): string {
  const st = game.s.care.stats;
  if (game.held && m !== 'purr') return t.status.held;
  switch (m) {
    case 'sleep': return t.status.sleep;
    case 'eat': return t.status.eat;
    case 'purr': return t.status.purr;
    case 'angry': return game.activity ? t.status.angry : st.clean < 15 ? t.status.litter : t.status.grumpy;
    case 'hungry': return t.status.hungry;
    case 'play': return game.playing ? t.status.hunting : t.status.wantsPlay;
    case 'sleepy': return t.status.sleepy;
    default: return game.twitchy ? t.status.twitchy : st.mood > 75 ? t.status.happy : t.status.calm;
  }
}
