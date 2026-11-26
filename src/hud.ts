// HUD: top bar, need bars, action buttons, toasts, settings, intro and gift cards.

import { HINTS } from './data/care';
import { GIFTS, STAT_KEYS, type Game, type Gift, type StatKey } from './game';
import { LANGS, lang, t, type Lang } from './i18n';
import { platform } from './platform';
import type { Save } from './save/schema';
import { sfx } from './sound';

const ICON = {
  paw: `<svg viewBox="0 0 24 24"><g fill="#ffcf8a"><ellipse cx="12" cy="16" rx="5.5" ry="4.6"/><circle cx="5.5" cy="10" r="2.4"/><circle cx="9.3" cy="6" r="2.4"/><circle cx="14.7" cy="6" r="2.4"/><circle cx="18.5" cy="10" r="2.4"/></g></svg>`,
  moon: `<svg viewBox="0 0 24 24"><path d="M15.5 3.5a8.5 8.5 0 1 0 5 13.5 7 7 0 0 1-5-13.5z" fill="#ffd77a"/><path d="M19 4l.6 1.4L21 6l-1.4.6L19 8l-.6-1.4L17 6l1.4-.6z" fill="#fff2c4"/></svg>`,
  sun: `<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="5" fill="#ffc94a"/><g stroke="#ffc94a" stroke-width="2" stroke-linecap="round"><path d="M12 2v2.5M12 19.5V22M2 12h2.5M19.5 12H22M4.9 4.9l1.8 1.8M17.3 17.3l1.8 1.8M4.9 19.1l1.8-1.8M17.3 6.7l1.8-1.8"/></g></svg>`,
  sunset: `<svg viewBox="0 0 24 24"><path d="M5 16a7 7 0 0 1 14 0z" fill="#ff9a5a"/><path d="M3 19h18" stroke="#ffcf8a" stroke-width="2" stroke-linecap="round"/><path d="M12 4v3M5.5 8l1.6 1.6M18.5 8l-1.6 1.6" stroke="#ffb070" stroke-width="2" stroke-linecap="round"/></svg>`,
  rain: `<svg viewBox="0 0 24 24"><path d="M7 15a4 4 0 0 1 .6-8 5.5 5.5 0 0 1 10.6 1.6A3.3 3.3 0 0 1 17.5 15z" fill="#cfdcf2"/><path d="M8.5 17.5l-1 3M12.5 17.5l-1 3M16.5 17.5l-1 3" stroke="#8fb6f5" stroke-width="1.8" stroke-linecap="round"/></svg>`,
  gear: `<svg viewBox="0 0 24 24"><path fill="#f3dcc2" d="M19.4 13a7.6 7.6 0 0 0 0-2l2-1.6-2-3.4-2.4 1a7.5 7.5 0 0 0-1.7-1L15 3.5h-4l-.4 2.5a7.5 7.5 0 0 0-1.7 1l-2.4-1-2 3.4L6.6 11a7.6 7.6 0 0 0 0 2l-2.1 1.6 2 3.4 2.4-1a7.5 7.5 0 0 0 1.7 1l.4 2.5h4l.4-2.5a7.5 7.5 0 0 0 1.7-1l2.4 1 2-3.4zM13 15.5a3.5 3.5 0 1 1 0-7 3.5 3.5 0 0 1 0 7z" transform="translate(-1 0)"/></svg>`,
};

const STAT_META: Record<StatKey, { icon: string }> = {
  satiety: { icon: `<svg viewBox="0 0 24 24"><path d="M12 21s-8-5.2-8-11a4.6 4.6 0 0 1 8-3 4.6 4.6 0 0 1 8 3c0 5.8-8 11-8 11z" fill="#ff6b7a"/><ellipse cx="8.5" cy="8.5" rx="2" ry="1.4" fill="#fff" opacity=".55"/></svg>` },
  fun: { icon: `<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8" fill="#ffa94d"/><path d="M5 9c4 1 9 5 11 10M8 5c3 3 6 9 6 14M17 5c-4 2-9 8-11 11M19.5 10c-4 0-10 3-13 8" stroke="#d9721f" stroke-width="1.3" fill="none"/><ellipse cx="9" cy="8" rx="2.4" ry="1.5" fill="#fff" opacity=".45"/></svg>` },
  clean: { icon: `<svg viewBox="0 0 24 24" fill="#ffe17a"><path d="M10 3l1.6 4.8L16 9.5l-4.4 1.7L10 16l-1.6-4.8L4 9.5l4.4-1.7z"/><path d="M18 12l.9 2.4 2.3.8-2.3.9L18 18.5l-.9-2.4-2.3-.9 2.3-.8z"/><path d="M17 2.5l.6 1.5 1.5.6-1.5.6-.6 1.5-.6-1.5-1.5-.6 1.5-.6z"/></svg>` },
  rest: { icon: `<svg viewBox="0 0 24 24" fill="none" stroke="#b994ff" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round"><path d="M4 11h6l-6 8h6"/><path d="M13 4h7l-7 8h7" stroke-width="2"/></svg>` },
  mood: { icon: `<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9" fill="#ffd35a"/><circle cx="9" cy="10" r="1.3" fill="#7a4a1c"/><circle cx="15" cy="10" r="1.3" fill="#7a4a1c"/><path d="M8 14q4 4 8 0" stroke="#7a4a1c" stroke-width="1.6" fill="none" stroke-linecap="round"/><ellipse cx="8.5" cy="7.5" rx="2.6" ry="1.4" fill="#fff" opacity=".5"/></svg>` },
};

export type ActionKey = 'feed' | 'play' | 'clean' | 'light' | 'pet';
const ACTIONS: Record<ActionKey, { icon: string }> = {
  feed: { icon: `<svg viewBox="0 0 48 48"><defs><linearGradient id="ab" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fbeedb"/><stop offset="1" stop-color="#d7b98f"/></linearGradient></defs><ellipse cx="24" cy="24" rx="17" ry="5" fill="#9a6f4c"/><g fill="#b4662e"><circle cx="16" cy="22" r="3.4"/><circle cx="22" cy="20" r="3.6"/><circle cx="28" cy="21" r="3.4"/><circle cx="33" cy="23" r="3"/><circle cx="19" cy="17.5" r="3"/><circle cx="26" cy="16.5" r="3"/></g><g fill="#e09a56"><circle cx="21" cy="19" r="1.3"/><circle cx="27" cy="20" r="1.2"/><circle cx="18.5" cy="16.6" r="1"/></g><path d="M6 24q1 15 18 15t18-15q-18 6-36 0z" fill="url(#ab)"/><path d="M9 28q2 7 9 9.5q-5-4-6-9.500z" fill="#fff" opacity=".6"/><g fill="#b0835c" transform="translate(25 32) scale(.42)"><ellipse cx="0" cy="2" rx="6" ry="5"/><circle cx="-6" cy="-5" r="2.4"/><circle cx="-2" cy="-8" r="2.4"/><circle cx="3" cy="-8" r="2.4"/><circle cx="7" cy="-5" r="2.4"/></g></svg>` },
  play: { icon: `<svg viewBox="0 0 48 48"><defs><linearGradient id="af" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#e8d2ff"/><stop offset="1" stop-color="#8a5ad6"/></linearGradient></defs><path d="M10 40L36 9" stroke="#c99a5b" stroke-width="3" stroke-linecap="round"/><path d="M36 8c-12 2-20 10-22 22 10-1 19-8 22-22z" fill="url(#af)"/><path d="M36 8L15 29" stroke="#f3e8ff" stroke-width="1.4"/><path d="M30 12l-5 1M27 16l-6 1M24 20l-6 1M33 14l-1 5M29 18l-1 5" stroke="#7b4cc6" stroke-width="1" opacity=".6"/><circle cx="10" cy="40" r="3" fill="#ffd86a"/></svg>` },
  clean: { icon: `<svg viewBox="0 0 48 48"><path d="M34 6L22 26" stroke="#b07a45" stroke-width="3.4" stroke-linecap="round"/><path d="M18 22l9 6-4 13c-6-1-12-5-15-10z" fill="#f2b84b"/><path d="M18 22l9 6" stroke="#c4462e" stroke-width="3.4" stroke-linecap="round"/><path d="M12 31l9 5M14 27l10 6M10 35l8 4" stroke="#c98a2a" stroke-width="1.2"/><path d="M38 30l1 2.6 2.6 1-2.6 1L38 37l-1-2.4-2.6-1 2.6-1z" fill="#fff4b0"/><path d="M6 18l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8z" fill="#fff4b0"/></svg>` },
  light: { icon: `<svg viewBox="0 0 48 48"><defs><radialGradient id="al" cx="45%" cy="35%" r="65%"><stop offset="0" stop-color="#fffbe0"/><stop offset=".6" stop-color="#ffd84d"/><stop offset="1" stop-color="#f0a21f"/></radialGradient></defs><circle class="bulb-halo" cx="24" cy="19" r="18" fill="#ffe27a" opacity=".35"/><path class="bulb-glass" d="M24 6a12 12 0 0 0-7 21.7c1.2 1 2 2.4 2 4V33h10v-1.3c0-1.6.8-3 2-4A12 12 0 0 0 24 6z" fill="url(#al)"/><path d="M21 22l3 4 3-4" stroke="#d98a1a" stroke-width="1.4" fill="none"/><ellipse cx="19.5" cy="13" rx="3" ry="4.5" fill="#fff" opacity=".55" transform="rotate(30 19.5 13)"/><rect x="19" y="33" width="10" height="3" rx="1" fill="#9aa3ad"/><rect x="19.5" y="36.500" width="9" height="3" rx="1" fill="#7d8690"/><rect x="21" y="40" width="6" height="2.4" rx="1.2" fill="#646c75"/></svg>` },
  pet: { icon: `<svg viewBox="0 0 48 48"><defs><linearGradient id="ah" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffe6d2"/><stop offset="1" stop-color="#f2b896"/></linearGradient></defs><path d="M14 26V13a2.600 2.600 0 0 1 5.200 0v9V9.500a2.600 2.600 0 0 1 5.200 0V22V11a2.600 2.600 0 0 1 5.200 0v12V15a2.600 2.600 0 0 1 5.200 0v14c0 8-5 13-12 13-5 0-8-3-11-7l-5-7a2.500 2.500 0 0 1 4-3z" fill="url(#ah)" stroke="#d9906e" stroke-width="1.200" stroke-linejoin="round"/><path d="M40 8c1.500-2 4.500-.500 3.500 2-.700 1.600-3.500 3-3.500 3s-2.800-1.400-3.500-3c-1-2.500 2-4 3.500-2z" fill="#ff7a8a"/></svg>` },
};

export class Hud {
  private bars = new Map<StatKey, HTMLElement>();
  private fills = new Map<StatKey, HTMLElement>();
  private prev: Partial<Record<StatKey, number>> = {};
  private buttons = new Map<ActionKey, HTMLButtonElement>();
  private nameEl: HTMLElement;
  private statusEl: HTMLElement;
  private dayEl: HTMLElement;
  private todEl: HTMLElement;
  private toasts: HTMLElement;
  private sheet: HTMLDialogElement;
  private intro: HTMLDialogElement;
  private giftCard: HTMLDialogElement;
  private installEvt: (Event & { prompt?: () => void }) | null = null;
  private lastTod = '';
  private lastStatus = '';

  constructor(private root: HTMLElement, private game: Game, onAction: (a: ActionKey) => void, private onGiftDebug: () => void) {
    root.insertAdjacentHTML('beforeend', `
      <header class="topbar">
        <div class="pill glass">
          <span class="avatar">${ICON.paw}</span>
          <span class="who"><b class="name"></b><small class="status"></small></span>
          <span class="day"></span>
          <span class="tod"></span>
        </div>
        <button class="round glass gear" aria-label="${t.settings.title}">${ICON.gear}</button>
      </header>
      <div class="toasts" aria-live="polite"></div>
      <section class="panel">
        <div class="stats">${STAT_KEYS.map((k) => `
          <div class="stat" data-k="${k}">
            <span class="sico">${STAT_META[k].icon}</span>
            <span class="slabel">${t.stat[k]}</span>
            <div class="bar"><i></i></div>
          </div>`).join('')}
        </div>
        <div class="actions">${(Object.keys(ACTIONS) as ActionKey[]).map((a) => `
          <button class="act" data-a="${a}" aria-label="${t.act[a]}">
            <span class="aico">${ACTIONS[a].icon}</span>
            <span class="alabel">${t.act[a]}</span>
          </button>`).join('')}
        </div>
      </section>

      <dialog class="sheet">
        <form method="dialog" class="sheet-in">
          <div class="sheet-head"><h2>${t.settings.title}</h2><button class="x" value="close" aria-label="${t.settings.close}">✕</button></div>
          <label class="field">${t.settings.catName}<input name="catname" maxlength="16" autocomplete="off"></label>
          <div class="trust"><span>${t.settings.trust}</span><span class="hearts"></span></div>
          <label class="switch"><span>${t.settings.sound}</span><input type="checkbox" class="sound-toggle"><i></i></label>
          <div class="trust"><span>${t.settings.language}</span><span class="seg">${(Object.keys(LANGS) as Lang[]).map((l) => `<button type="button" class="seg-b${l === lang ? ' on' : ''}" data-lang="${l}">${LANGS[l].langName}</button>`).join('')}</span></div>
          <div class="trust stack"><span>${t.settings.graphics}</span><span class="seg">${(['auto', 'low', 'mid', 'high'] as const).map((q) => `<button type="button" class="seg-b" data-q="${q}">${t.settings.quality[q]}</button>`).join('')}</span></div>
          <h3>${t.settings.gifts} <small class="gift-count"></small></h3>
          <div class="gifts"></div>
          <div class="install-box">
            <button type="button" class="btn install" hidden>${t.settings.install}</button>
            <p class="ios-hint" hidden>${t.settings.iosHint}</p>
          </div>
          <div class="row">
            <button type="button" class="btn ghost debug-gift" hidden>${t.settings.debugGift}</button>
            <button type="button" class="btn danger reset">${t.settings.reset}</button>
          </div>
          <p class="tip">${t.settings.tip}</p>
        </form>
      </dialog>

      <dialog class="sheet intro">
        <form method="dialog" class="sheet-in center">
          <img class="intro-cat" src="/icon.svg" alt="">
          <h2>${t.intro.title}</h2>
          <p class="lead">${t.intro.lead}</p>
          <label class="field">${t.intro.nameLabel}<input name="newname" maxlength="16" autocomplete="off" value="${t.defaultName}"></label>
          <button class="btn big" value="ok">${t.intro.ok}</button>
        </form>
      </dialog>

      <dialog class="sheet giftcard">
        <form method="dialog" class="sheet-in center">
          <div class="rays"></div>
          <div class="gift-big"></div>
          <small class="gift-tag"></small>
          <h2 class="gift-title"></h2>
          <p class="lead gift-sub"></p>
          <button class="btn big" value="ok">${t.gift.thanks}</button>
        </form>
      </dialog>`);

    const q = <T extends Element>(s: string) => root.querySelector<T>(s)!;
    this.nameEl = q('.name');
    this.statusEl = q('.status');
    this.dayEl = q('.day');
    this.todEl = q('.tod');
    this.toasts = q('.toasts');
    this.sheet = q('dialog.sheet:not(.intro):not(.giftcard)');
    this.intro = q('dialog.intro');
    this.giftCard = q('dialog.giftcard');
    root.querySelectorAll<HTMLElement>('.stat').forEach((el) => {
      const k = el.dataset.k as StatKey;
      this.bars.set(k, el);
      this.fills.set(k, el.querySelector('i')!);
    });
    root.querySelectorAll<HTMLButtonElement>('.act').forEach((b) => {
      this.buttons.set(b.dataset.a as ActionKey, b);
      b.addEventListener('click', () => { this.pulse(b, 'bump'); onAction(b.dataset.a as ActionKey); });
    });
    q('.gear').addEventListener('click', () => { sfx.tap(); this.openSheet(); });
    for (const d of [this.sheet, this.intro, this.giftCard]) d.addEventListener('close', () => sfx.tap());
    this.wireSheet();
  }

  private pulse(el: HTMLElement, cls: string) {
    el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls);
  }

  /** "No" feedback when an action doesn't apply right now. */
  deny(a: ActionKey) {
    this.pulse(this.buttons.get(a)!, 'deny');
    platform.haptic('success');
  }

  update(status: string, weather: 'clear' | 'rain') {
    const g = this.game, s = g.s;
    if (this.nameEl.textContent !== s.cat.name) this.nameEl.textContent = s.cat.name;
    if (status !== this.lastStatus) {
      this.lastStatus = status;
      this.statusEl.textContent = status;
      this.pulse(this.statusEl, 'swap');
    }
    const day = t.day(g.day);
    if (this.dayEl.textContent !== day) this.dayEl.textContent = day;
    const tod = timeOfDay() + weather;
    if (tod !== this.lastTod) {
      this.lastTod = tod;
      const t = timeOfDay();
      this.todEl.innerHTML = weather === 'rain' ? ICON.rain : t === 'day' ? ICON.sun : t === 'eve' ? ICON.sunset : ICON.moon;
    }
    for (const k of STAT_KEYS) {
      const el = this.bars.get(k)!;
      const v = s.care.stats[k];
      const before = this.prev[k];
      this.prev[k] = v;
      this.fills.get(k)!.style.width = `${v.toFixed(1)}%`;
      const level = v < 25 ? 'low' : v < 55 ? 'mid' : 'high';
      if (el.dataset.level !== level) el.dataset.level = level;
      if (before !== undefined && v - before >= 2.5) this.gain(el, v - before);
    }
    this.buttons.get('play')!.classList.toggle('on', g.playing);
    this.buttons.get('light')!.classList.toggle('off', !s.care.lightsOn);
    this.buttons.get('feed')!.classList.toggle('hint', s.care.stats.satiety < HINTS.feedBelow && !s.care.asleep);
    this.buttons.get('clean')!.classList.toggle('hint', s.care.stats.clean < HINTS.cleanBelow);
    this.buttons.get('play')!.classList.toggle('hint', s.care.stats.fun < HINTS.playBelow && !s.care.asleep && !g.playing);
    this.buttons.get('light')!.classList.toggle('hint', s.care.stats.rest < HINTS.lightBelow && s.care.lightsOn && !s.care.asleep);
  }

  private gain(el: HTMLElement, amount: number) {
    this.pulse(el, 'gain');
    const p = document.createElement('b');
    p.className = 'plus';
    p.textContent = `+${Math.round(amount)}`;
    el.appendChild(p);
    setTimeout(() => p.remove(), 1100);
  }

  toast(text: string, kind: 'info' | 'warn' | 'good' = 'info') {
    const t = document.createElement('div');
    t.className = `toast glass ${kind}`;
    t.textContent = text;
    this.toasts.appendChild(t);
    while (this.toasts.children.length > 2) this.toasts.firstElementChild!.remove();
    setTimeout(() => t.classList.add('out'), 2800);
    setTimeout(() => t.remove(), 3300);
  }

  showIntro(done: () => void) {
    const input = this.intro.querySelector('[name=newname]') as HTMLInputElement;
    this.intro.addEventListener('close', () => {
      this.game.s.cat.name = input.value.trim() || t.defaultName;
      this.game.save();
      done();
    }, { once: true });
    this.intro.addEventListener('cancel', (e) => e.preventDefault());
    this.intro.showModal();
  }

  showGift(g: Gift, isNew: boolean) {
    const s = this.game.s;
    this.giftCard.querySelector('.gift-big')!.textContent = g.emoji;
    this.giftCard.querySelector('.gift-tag')!.textContent = isNew ? t.gift.tagNew(s.gifts.found.length, GIFTS.length) : t.gift.tagDup;
    this.giftCard.querySelector('.gift-title')!.textContent = t.gift.title(s.cat.name, t.gifts[g.id]);
    this.giftCard.querySelector('.gift-sub')!.textContent = isNew ? t.gift.subNew : t.gift.subDup;
    this.modal(this.giftCard);
  }

  private openSheet() {
    const s = this.game.s;
    (this.sheet.querySelector('[name=catname]') as HTMLInputElement).value = s.cat.name;
    const full = Math.round(s.care.trust / 20);
    this.sheet.querySelector('.hearts')!.innerHTML = Array.from({ length: 5 }, (_, i) => `<b class="${i < full ? 'on' : ''}">♥</b>`).join('');
    (this.sheet.querySelector('.sound-toggle') as HTMLInputElement).checked = sfx.enabled;
    this.sheet.querySelectorAll<HTMLElement>('.seg-b[data-q]').forEach((b) => b.classList.toggle('on', b.dataset.q === s.settings.quality));
    this.sheet.querySelector('.gift-count')!.textContent = `${s.gifts.found.length} / ${GIFTS.length}`;
    this.sheet.querySelector('.gifts')!.innerHTML = GIFTS.map((g) => {
      const has = s.gifts.found.includes(g.id);
      return `<div class="gift-cell ${has ? 'has' : ''}" title="${has ? t.gifts[g.id] : t.gift.unknown}">${has ? g.emoji : '?'}</div>`;
    }).join('');
    (this.sheet.querySelector('.install') as HTMLElement).hidden = !this.installEvt || platform.kind === 'telegram';
    const ios = /iphone|ipad|ipod/i.test(navigator.userAgent) && !matchMedia('(display-mode: standalone)').matches;
    (this.sheet.querySelector('.ios-hint') as HTMLElement).hidden = !ios || platform.kind === 'telegram';
    (this.sheet.querySelector('.debug-gift') as HTMLElement).hidden = !new URLSearchParams(location.search).has('debug');
    this.modal(this.sheet);
  }

  /** Open a sheet; the host's Back control (Telegram's) closes it while it is open. */
  private modal(d: HTMLDialogElement) {
    d.showModal();
    platform.back(() => d.close());
    d.addEventListener('close', () => platform.back(null), { once: true });
  }

  private wireSheet() {
    const input = this.sheet.querySelector('[name=catname]') as HTMLInputElement;
    input.addEventListener('change', () => {
      const v = input.value.trim();
      if (v) { this.game.s.cat.name = v; this.game.save(); }
    });
    const snd = this.sheet.querySelector('.sound-toggle') as HTMLInputElement;
    snd.addEventListener('change', () => { sfx.setEnabled(snd.checked); sfx.unlock(); sfx.pop(); });
    this.sheet.querySelector('.reset')!.addEventListener('click', () => {
      if (confirm(t.settings.resetConfirm)) { this.game.reset(); location.reload(); }
    });
    // graphics quality applies at once: the scene reads the setting every frame
    const tiers = [...this.sheet.querySelectorAll<HTMLElement>('.seg-b[data-q]')];
    tiers.forEach((b) => b.addEventListener('click', () => {
      this.game.s.settings.quality = b.dataset.q as Save['settings']['quality'];
      this.game.save();
      tiers.forEach((o) => o.classList.toggle('on', o === b));
    }));
    // the whole interface is built once, so a new language takes a reload
    this.sheet.querySelectorAll<HTMLElement>('.seg-b[data-lang]').forEach((b) => b.addEventListener('click', () => {
      if (b.dataset.lang === lang) return;
      this.game.s.settings.lang = b.dataset.lang as Lang;
      this.game.saveNow();        // the reload comes next: a write held back by the 2 s gap would be lost
      location.reload();
    }));
    this.sheet.querySelector('.debug-gift')!.addEventListener('click', () => { this.onGiftDebug(); this.sheet.close(); });
    for (const d of [this.sheet, this.giftCard]) d.addEventListener('click', (e) => { if (e.target === d) d.close(); });
    window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); this.installEvt = e; });
    this.sheet.querySelector('.install')!.addEventListener('click', () => { this.installEvt?.prompt?.(); this.installEvt = null; this.sheet.close(); });
  }
}

export function timeOfDay(d = new Date()): 'day' | 'eve' | 'night' {
  const forced = new URLSearchParams(location.search).get('time');
  if (forced === 'day' || forced === 'eve' || forced === 'night') return forced;
  const h = d.getHours();
  return h >= 7 && h < 17 ? 'day' : h >= 17 && h < 21 ? 'eve' : 'night';
}
