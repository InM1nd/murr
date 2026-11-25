// Everything that depends on where the game runs (installed web app or Telegram) goes
// through this object. The rest of the code never touches localStorage, navigator.vibrate
// or window.Telegram itself. Spec: docs/specs/07-save-platforms.md.

import type { Cloud } from '../save/cloud';
import type { KV } from '../save/store';
import { pwa } from './pwa';
import { loadTelegramScript, looksLikeTelegram, telegram, telegramApp } from './telegram';

export type Haptic = 'tap' | 'success' | 'warn' | 'heavy';

export interface Platform {
  kind: 'pwa' | 'telegram';
  /** Local key-value storage; reads are synchronous. */
  kv: KV;
  /** A remote copy of the save that follows the player between devices, where there is one. */
  cloud: Cloud | null;
  haptic(kind: Haptic): void;
  /** Languages the system prefers, most wanted first ('uk-UA', 'en', …). */
  locales(): string[];
  /** Once, before anything is drawn: tell the host we are here, claim the screen, learn its insets. */
  start(): void;
  /** The host's own "back" control: show it and call `handler`, or hide it with null. */
  back(handler: (() => void) | null): void;
  /** The game is being put away (tab hidden, app minimised): the moment to save. */
  onPause(cb: () => void): void;
}

/** A web app until initPlatform() finds out otherwise. */
export let platform: Platform = pwa();

/**
 * Find out where we are. Inside Telegram its script is loaded and the Telegram platform
 * takes over; `?tg=1` does the same with a stand-in, for trying it in a browser.
 * Anything going wrong here leaves the game a plain web app.
 */
export async function initPlatform(): Promise<void> {
  try {
    if (new URLSearchParams(location.search).has('tg')) (await import('./telegram-mock')).installTelegramMock();
    else if (looksLikeTelegram()) await loadTelegramScript();
    else return;
    const wa = telegramApp();
    if (wa) platform = telegram(wa);
  } catch { /* stay a web app */ }
}
