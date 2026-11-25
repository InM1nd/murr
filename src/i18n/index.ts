// Languages of the game: Ukrainian and English. Code reads texts as `t.settings.title`
// or `t.toast.full(name)`; `t` is swapped as a whole when the language is set, which
// happens once, right after the save is loaded and before anything is drawn.

import { en } from './en';
import { uk } from './uk';

export type Lang = 'uk' | 'en';
export type Strings = typeof uk;
export const LANGS: Record<Lang, Strings> = { uk, en };

export let lang: Lang = 'uk';
export let t: Strings = uk;

/**
 * The player's choice if there is one. Otherwise the first of the system's preferred
 * languages that the game speaks (so "Russian, then Ukrainian, then English" gets
 * Ukrainian), and English when none of them is.
 */
export function pickLang(choice: Lang | null, systemLocales: readonly string[]): Lang {
  if (choice === 'uk' || choice === 'en') return choice;
  for (const locale of systemLocales) {
    const code = locale.toLowerCase().split('-')[0];
    if (code === 'uk' || code === 'en') return code;
  }
  return 'en';
}

export function setLang(next: Lang): void {
  lang = next;
  t = LANGS[next];
}
