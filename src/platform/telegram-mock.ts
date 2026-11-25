// A stand-in for Telegram, for trying the Mini App side in an ordinary browser: open the
// game with `?tg=1`. It draws a fake Telegram header (with the Back button when the game
// asks for it), reports insets as a fullscreen Mini App would, and keeps "cloud storage"
// in this browser under its own keys. Loaded only for `?tg=1`, never in a normal launch.
//
//   ?tg=1&tglang=en   — the language Telegram would report
//   window.tgMock     — { calls: every call the game made, cloud: the stored cloud keys }

import type { TgWebApp } from './telegram';

const HEADER_H = 52;
const CLOUD_PREFIX = 'tgmock.cloud.';

export function installTelegramMock(): void {
  const params = new URLSearchParams(location.search);
  const calls: string[] = [];
  const handlers = new Map<string, Array<() => void>>();
  const note = (what: string) => { calls.push(what); };

  const bar = document.createElement('div');
  bar.style.cssText = `position:fixed;left:0;right:0;top:0;height:${HEADER_H}px;z-index:9999;display:flex;align-items:center;gap:10px;padding:0 14px;font:600 14px system-ui;color:#fff;background:rgba(30,30,34,.55);pointer-events:none`;
  const backBtn = document.createElement('button');
  backBtn.textContent = '‹ Back';
  backBtn.style.cssText = 'pointer-events:auto;display:none;border:0;border-radius:14px;padding:6px 12px;font:inherit;color:#fff;background:rgba(0,0,0,.45);cursor:pointer';
  const label = document.createElement('span');
  label.textContent = 'Telegram (mock)';
  bar.append(backBtn, label);
  const mount = () => document.body.appendChild(bar);
  if (document.body) mount(); else document.addEventListener('DOMContentLoaded', mount);

  let onBack: (() => void) | null = null;
  backBtn.addEventListener('click', () => { note('BackButton:click'); onBack?.(); });

  const wa: TgWebApp = {
    initData: 'mock',
    initDataUnsafe: { user: { first_name: 'Mock', language_code: params.get('tglang') ?? 'uk' } },
    platform: 'mock',
    // as in a fullscreen Mini App: Telegram's own buttons lie over the top of the page
    safeAreaInset: { top: 0, bottom: 0, left: 0, right: 0 },
    contentSafeAreaInset: { top: HEADER_H, bottom: 0, left: 0, right: 0 },
    isVersionAtLeast: () => true,
    ready: () => note('ready'),
    expand: () => note('expand'),
    disableVerticalSwipes: () => note('disableVerticalSwipes'),
    setHeaderColor: (c) => { note(`setHeaderColor:${c}`); },
    setBackgroundColor: (c) => { note(`setBackgroundColor:${c}`); },
    onEvent: (name, handler) => { handlers.set(name, [...(handlers.get(name) ?? []), handler]); },
    BackButton: {
      show: () => { note('BackButton:show'); backBtn.style.display = 'block'; },
      hide: () => { note('BackButton:hide'); backBtn.style.display = 'none'; },
      onClick: (cb) => { onBack = cb; },
      offClick: (cb) => { if (onBack === cb) onBack = null; },
    },
    HapticFeedback: {
      impactOccurred: (style) => note(`haptic:impact:${style}`),
      notificationOccurred: (type) => note(`haptic:notification:${type}`),
    },
    CloudStorage: {
      setItem: (key, value, cb) => {
        note(`cloud:set:${key}`);
        if (value.length > 4096 || !/^[A-Za-z0-9_-]{1,128}$/.test(key)) return cb?.('bad key or value', false);
        localStorage.setItem(CLOUD_PREFIX + key, value);
        setTimeout(() => cb?.(null, true), 30);
      },
      getItems: (keys, cb) => {
        note(`cloud:get:${keys.join(',')}`);
        setTimeout(() => cb(null, Object.fromEntries(keys.map((k) => [k, localStorage.getItem(CLOUD_PREFIX + k) ?? '']))), 30);
      },
    },
  };

  const cloud = () => Object.fromEntries(Object.keys(localStorage).filter((k) => k.startsWith(CLOUD_PREFIX)).map((k) => [k.slice(CLOUD_PREFIX.length), localStorage.getItem(k)]));
  Object.assign(window, {
    Telegram: { WebApp: wa },
    tgMock: { calls, get cloud() { return cloud(); }, fire: (name: string) => handlers.get(name)?.forEach((h) => h()) },
  });
}
