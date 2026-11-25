// The game as a plain web page or an installed web app.

import type { Haptic, Platform } from './index';

const BUZZ: Record<Haptic, number | number[]> = { tap: 12, success: [18, 40, 18], warn: [30, 40, 30], heavy: [30, 40, 60] };

export function pwa(): Platform {
  return {
    kind: 'pwa',
    kv: {
      // storage can be blocked (private mode, embedded views): the game must still run
      get(key) { try { return localStorage.getItem(key); } catch { return null; } },
      set(key, value) { localStorage.setItem(key, value); },
      remove(key) { try { localStorage.removeItem(key); } catch { /* nothing to remove */ } },
    },
    cloud: null,
    locales() { return [...(navigator.languages ?? []), navigator.language].filter(Boolean); },
    haptic(kind) { try { navigator.vibrate?.(BUZZ[kind]); } catch { /* not allowed before the first tap */ } },
    start() { /* nothing to set up: the browser already is the platform */ },
    back() { /* a web page has no back button of ours */ },
    onPause(cb) {
      document.addEventListener('visibilitychange', () => { if (document.hidden) cb(); });
      window.addEventListener('pagehide', cb);
    },
  };
}
