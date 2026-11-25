// The game inside Telegram, as a Mini App. Names and "since Bot API x.y" versions below were
// checked against https://core.telegram.org/bots/webapps; every call that is not in the
// oldest clients is guarded by isVersionAtLeast, so an old Telegram just gets less.
// NOT yet tried on a real phone: see docs/specs/07-save-platforms.md, "Проверка".

import type { Cloud } from '../save/cloud';
import type { Haptic, Platform } from './index';
import { pwa } from './pwa';

const SCRIPT = 'https://telegram.org/js/telegram-web-app.js?65';
/** Felt cream of the top bar, and the dark room edge behind everything. */
const HEADER = '#fbf0df', BACKGROUND = '#2a1a16';

type Insets = Partial<Record<'top' | 'bottom' | 'left' | 'right', number>>;
type Done<T> = (error: unknown, result?: T) => void;

/** The part of window.Telegram.WebApp this game uses. */
export interface TgWebApp {
  initData: string;
  initDataUnsafe?: { user?: { first_name?: string; language_code?: string } };
  platform?: string;
  safeAreaInset?: Insets;
  contentSafeAreaInset?: Insets;
  isVersionAtLeast(version: string): boolean;
  ready(): void;
  expand(): void;
  disableVerticalSwipes?(): void;
  setHeaderColor?(color: string): void;
  setBackgroundColor?(color: string): void;
  onEvent(name: string, handler: () => void): void;
  BackButton?: { show(): void; hide(): void; onClick(cb: () => void): void; offClick(cb: () => void): void };
  HapticFeedback?: { impactOccurred(style: 'light' | 'medium' | 'heavy' | 'rigid' | 'soft'): void; notificationOccurred(type: 'error' | 'success' | 'warning'): void };
  CloudStorage?: { setItem(key: string, value: string, cb?: Done<boolean>): void; getItems(keys: string[], cb: Done<Record<string, string>>): void };
}

/** The page was opened by a Telegram client (it passes launch data in the address, and mobile clients inject a bridge). */
export function looksLikeTelegram(): boolean {
  return location.hash.includes('tgWebAppData') || 'TelegramWebviewProxy' in window;
}

/** Telegram's own script is only fetched inside Telegram: the web app itself talks to no one. */
export function loadTelegramScript(timeoutMs = 4000): Promise<void> {
  return new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = SCRIPT;
    s.onload = () => resolve();
    s.onerror = () => reject(new Error('telegram script failed'));
    setTimeout(() => reject(new Error('telegram script timed out')), timeoutMs);
    document.head.appendChild(s);
  });
}

/** The Mini App object, if there is one and it was really launched by Telegram (outside it, initData is empty). */
export function telegramApp(): TgWebApp | null {
  const wa = (window as unknown as { Telegram?: { WebApp?: TgWebApp } }).Telegram?.WebApp;
  return wa && typeof wa.initData === 'string' && wa.initData !== '' ? wa : null;
}

function cloudOf(wa: TgWebApp): Cloud | null {
  const cs = wa.CloudStorage;
  if (!cs || !wa.isVersionAtLeast('6.9')) return null;
  return {
    get: (keys) => new Promise((resolve, reject) => cs.getItems(keys, (err, values) => {
      if (err) return reject(err);
      // keys that were never set come back as empty strings
      resolve(Object.fromEntries(Object.entries(values ?? {}).filter(([, v]) => v !== '')));
    })),
    set: (key, value) => new Promise((resolve, reject) => cs.setItem(key, value, (err) => (err ? reject(err) : resolve()))),
  };
}

export function telegram(wa: TgWebApp): Platform {
  const web = pwa();
  const since = (v: string) => wa.isVersionAtLeast(v);
  let backHandler: (() => void) | null = null;

  /** Keep the interface clear of the notch and of Telegram's own buttons (they overlap the page in fullscreen). */
  const applyInsets = () => {
    const sum = (side: keyof Insets) => (wa.safeAreaInset?.[side] ?? 0) + (wa.contentSafeAreaInset?.[side] ?? 0);
    const root = document.documentElement.style;
    root.setProperty('--inset-top', `${sum('top')}px`);
    root.setProperty('--inset-bottom', `${sum('bottom')}px`);
  };

  const buzz: Record<Haptic, () => void> = {
    tap: () => wa.HapticFeedback?.impactOccurred('light'),
    heavy: () => wa.HapticFeedback?.impactOccurred('heavy'),
    success: () => wa.HapticFeedback?.notificationOccurred('success'),
    warn: () => wa.HapticFeedback?.notificationOccurred('warning'),
  };

  return {
    kind: 'telegram',
    kv: web.kv,
    cloud: cloudOf(wa),
    locales() { return [wa.initDataUnsafe?.user?.language_code ?? '', ...web.locales()].filter(Boolean); },
    haptic(kind) { if (since('6.1')) try { buzz[kind](); } catch { /* not supported on this client */ } },
    start() {
      wa.ready();
      wa.expand();
      // without this, stroking the cat downwards drags the whole Mini App shut
      if (since('7.7')) wa.disableVerticalSwipes?.();
      if (since('6.9')) { wa.setHeaderColor?.(HEADER); wa.setBackgroundColor?.(BACKGROUND); }
      applyInsets();
      for (const ev of ['viewportChanged', 'safeAreaChanged', 'contentSafeAreaChanged']) wa.onEvent(ev, applyInsets);
    },
    back(handler) {
      const bb = wa.BackButton;
      if (!bb || !since('6.1')) return;
      if (backHandler) bb.offClick(backHandler);
      backHandler = handler;
      if (handler) { bb.onClick(handler); bb.show(); } else bb.hide();
    },
    onPause(cb) {
      web.onPause(cb);
      if (since('8.0')) wa.onEvent('deactivated', cb);
    },
  };
}
