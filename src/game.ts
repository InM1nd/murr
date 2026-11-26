// Game model: needs, sleep, activities, offline simulation, persistence.

import { pickLang, setLang, t, type Strings } from './i18n';
import { platform } from './platform';
import { STAT_KEYS, fresh, type SaveV2, type StatKey } from './save/schema';
import { clearSave, loadSave, writeSave } from './save/store';

export { STAT_KEYS };
export type { StatKey };

export type Mood = 'calm' | 'hungry' | 'angry' | 'purr' | 'eat' | 'play' | 'sleep' | 'sleepy';
export type Pose = 'sit' | 'curl' | 'crouch';

/** What the cat can bring. The names live in i18n (`t.gifts[id]`). */
export interface Gift { id: keyof Strings['gifts']; emoji: string }
export const GIFTS: Gift[] = [
  { id: 'mouse', emoji: '🐭' },
  { id: 'sock', emoji: '🧦' },
  { id: 'leaf', emoji: '🍂' },
  { id: 'feather', emoji: '🪶' },
  { id: 'cap', emoji: '🔘' },
  { id: 'ribbon', emoji: '🎀' },
  { id: 'key', emoji: '🗝️' },
  { id: 'flower', emoji: '🌸' },
  { id: 'shell', emoji: '🐚' },
  { id: 'coin', emoji: '🪙' },
  { id: 'yarn', emoji: '🧶' },
  { id: 'fish', emoji: '🐟' },
];

type ActivityKind = 'eat' | 'purr' | 'angry';
interface Activity { kind: ActivityKind; until: number }

const HOUR = 3_600_000;

// Per-hour change while awake / asleep.
const AWAKE: Record<StatKey, number> = { satiety: -6, fun: -7, clean: -3.5, rest: -5, mood: 0 };
const ASLEEP: Record<StatKey, number> = { satiety: -3, fun: -1, clean: -1.5, rest: +24, mood: 0 };

const clamp = (v: number, a = 0, b = 100) => Math.max(a, Math.min(b, v));

export type Toast = (text: string, kind?: 'info' | 'warn' | 'good') => void;

export class Game {
  s: SaveV2;
  /** The stored save belongs to a newer version of the game: nothing is written over it. */
  locked = false;
  /** Game-time multiplier, `?speed=60` makes one real minute = one hour. */
  speed: number;
  activity: Activity | null = null;
  playing = false;
  playUntil = 0;
  overstim = 0; // petting over-stimulation, decays quickly
  lastPounce = 0;
  absentReport: string | null = null;
  /** True on the very first launch (no save yet) — used for the intro card. */
  isNew = false;
  private listeners: Array<(ev: string) => void> = [];

  constructor(private toast: Toast) {
    this.speed = Number(new URLSearchParams(location.search).get('speed')) || 1;
    const loaded = loadSave(platform.kv, Date.now());
    this.s = loaded.save;
    this.isNew = loaded.isNew;
    this.locked = loaded.locked;
    setLang(pickLang(this.s.settings.lang, platform.locales()));
    if (!this.s.cat.name) this.s.cat.name = t.defaultName;
    this.catchUp();
  }

  on(fn: (ev: string) => void) { this.listeners.push(fn); }
  private emit(ev: string) { this.listeners.forEach((f) => f(ev)); }

  // ---------- persistence ----------
  /** Called with the stored text after every save (used to mirror it to the cloud). */
  afterSave: ((json: string) => void) | null = null;
  save() {
    if (this.locked) return;
    // The write stays a statement of its own: as the argument of `afterSave?.(…)` it would be
    // skipped whenever there is no mirror (the web app), since an optional call drops its arguments.
    const json = writeSave(platform.kv, this.s, Date.now());
    this.afterSave?.(json);
  }
  reset() { clearSave(platform.kv); this.locked = false; this.s = fresh(Date.now()); this.activity = null; this.playing = false; this.save(); this.emit('reset'); }

  get day() { return Math.floor((Date.now() - this.s.cat.bornAt) / (24 * HOUR)) + 1; }

  // ---------- simulation ----------
  /** Simulate the time the app was closed, in 5-minute steps (capped at 3 days). */
  private catchUp() {
    const now = Date.now();
    const away = Math.min(now - this.s.care.lastTick, 72 * HOUR) * this.speed;
    const before = { ...this.s.care.stats };
    const step = 5 * 60_000;
    for (let t = 0; t < away; t += step) this.simulate(Math.min(step, away - t), away > 10 * 60_000);
    if (away > 10 * 60_000) {
      const h = away / HOUR;
      const lost = STAT_KEYS.filter((k) => before[k] - this.s.care.stats[k] > 15);
      this.absentReport = h >= 1
        ? t.toast.away(h) + (lost.length ? ' ' + t.toast.missed(this.s.cat.name) : '')
        : null;
      // A cat that trusts you brings gifts while you're away.
      if (h >= 2 && !this.s.gifts.pending && this.s.care.trust >= 25 && Math.random() < 0.65) {
        const pool = GIFTS.filter((g) => !this.s.gifts.found.includes(g.id));
        const g = (pool.length ? pool : GIFTS)[Math.floor(Math.random() * (pool.length || GIFTS.length))];
        this.s.gifts.pending = g.id;
      }
    }
    this.s.care.lastTick = now;
  }

  private simulate(ms: number, offline = false) {
    const h = ms / HOUR;
    const st = this.s.care.stats;
    const rates = this.s.care.asleep ? ASLEEP : AWAKE;
    for (const k of STAT_KEYS) st[k] = clamp(st[k] + rates[k] * h);

    // Mood drifts toward the average of the other needs.
    const target = (st.satiety + st.fun + st.clean + st.rest) / 4;
    st.mood = clamp(st.mood + Math.sign(target - st.mood) * Math.min(Math.abs(target - st.mood), 10 * h));
    // Neglect slowly erodes trust; good care slowly builds it.
    if (target < 25) this.s.care.trust = clamp(this.s.care.trust - 1.5 * h);
    else if (target > 65) this.s.care.trust = clamp(this.s.care.trust + 0.4 * h);

    // Sleep rules.
    if (!this.s.care.asleep && (st.rest < 18 || (!this.s.care.lightsOn && st.rest < 90) || (offline && st.rest < 35))) {
      this.s.care.asleep = true;
    } else if (this.s.care.asleep && st.rest >= 100) {
      this.s.care.asleep = false;
      if (offline) this.s.care.lightsOn = true;
    }
  }

  /** Called every animation frame with real elapsed ms. */
  update(realMs: number) {
    const now = Date.now();
    // Real clock drives the sim, so background tabs / sleeping phones catch up correctly.
    if (now - this.s.care.lastTick > 60_000) this.catchUp();
    else { this.simulate((now - this.s.care.lastTick) * this.speed); this.s.care.lastTick = now; }
    realMs = Math.min(realMs, 1000);
    this.overstim = Math.max(0, this.overstim - (realMs / 1000) * 9);
    if (this.activity && now > this.activity.until) {
      this.activity = null;
      this.emit('activity-end');
    }
    if (this.playing && now > this.playUntil) this.stopPlay();
    // Food disappears from the bowl while eating.
    if (this.activity?.kind === 'eat') this.s.care.bowl = Math.max(0, this.s.care.bowl - realMs / 3500);
  }

  // ---------- derived ----------
  get mood(): Mood {
    const st = this.s.care.stats;
    if (this.s.care.asleep) return 'sleep';
    if (this.activity?.kind === 'angry') return 'angry';
    if (this.activity?.kind === 'eat') return 'eat';
    if (this.playing) return 'play';
    if (this.activity?.kind === 'purr') return 'purr';
    if (st.satiety < 25) return 'hungry';
    if (st.clean < 15 || st.mood < 18) return 'angry';
    if (st.fun < 25 && st.rest > 30) return 'play';
    if (st.rest < 25) return 'sleepy';
    return 'calm';
  }
  get pose(): Pose {
    const m = this.mood;
    return m === 'sleep' ? 'curl' : m === 'play' ? 'crouch' : 'sit';
  }
  /** Body-language warning: tail starts twitching before the cat snaps. */
  get twitchy() { return this.overstim > this.petLimit * 0.6; }
  get petLimit() { return 35 + this.s.care.trust * 0.8; }

  private act(kind: ActivityKind, ms: number) {
    this.activity = { kind, until: Date.now() + ms };
    this.emit('activity');
  }

  // ---------- actions ----------
  feed() {
    const st = this.s.care.stats;
    if (this.s.care.asleep) return this.toast(t.toast.asleepFood(this.s.cat.name));
    if (st.satiety > 92) { this.toast(t.toast.full(this.s.cat.name)); return; }
    if (this.playing) this.stopPlay();
    this.s.care.bowl = 1;
    st.satiety = clamp(st.satiety + 40);
    st.mood = clamp(st.mood + 4);
    this.s.care.trust = clamp(this.s.care.trust + 0.5);
    this.act('eat', 3500);
    this.emit('feed');
  }

  clean() {
    if (this.s.care.stats.clean > 95) return this.toast(t.toast.litterClean);
    this.s.care.stats.clean = 100;
    this.s.care.stats.mood = clamp(this.s.care.stats.mood + 3);
    this.emit('clean');
  }

  toggleLight() {
    this.s.care.lightsOn = !this.s.care.lightsOn;
    const st = this.s.care.stats;
    if (!this.s.care.lightsOn) {
      if (this.playing) this.stopPlay();
      if (st.rest < 90) { this.s.care.asleep = true; this.activity = null; this.emit('sleep'); }
      else this.toast(t.toast.notSleepy(this.s.cat.name));
    } else if (this.s.care.asleep) {
      this.s.care.asleep = false;
      if (st.rest < 60) {
        st.mood = clamp(st.mood - 8);
        this.act('angry', 4000);
        this.toast(t.toast.wokeUp(this.s.cat.name), 'warn');
      }
      this.emit('wake');
    }
    this.emit('light');
  }

  /** Petting — `amount` is accumulated stroke intensity. Returns what happened. */
  pet(amount: number): 'purr' | 'scratch' | 'sleep' | 'warn' {
    const st = this.s.care.stats;
    if (this.s.care.asleep) { st.mood = clamp(st.mood + amount * 0.02); return 'sleep'; }
    if (this.activity?.kind === 'angry' || (st.mood < 18 && this.s.care.trust < 50)) {
      return this.scratch();
    }
    this.overstim += amount;
    if (this.overstim > this.petLimit) return this.scratch();
    st.mood = clamp(st.mood + amount * 0.12);
    this.s.care.trust = clamp(this.s.care.trust + amount * 0.004);
    if (!this.activity || this.activity.kind === 'purr') this.act('purr', 2600);
    return this.twitchy ? 'warn' : 'purr';
  }
  private scratch(): 'scratch' {
    this.overstim = 0;
    this.s.care.stats.mood = clamp(this.s.care.stats.mood - 5);
    this.s.care.trust = clamp(this.s.care.trust - 1.5);
    this.act('angry', 4500);
    this.emit('scratch');
    return 'scratch';
  }

  startPlay(): boolean {
    const st = this.s.care.stats;
    if (this.s.care.asleep) { this.toast(t.toast.asleep(this.s.cat.name)); return false; }
    if (st.rest < 15) { this.toast(t.toast.tooTired(this.s.cat.name)); return false; }
    if (st.satiety < 10) { this.toast(t.toast.feedFirst); return false; }
    this.activity = null;
    this.playing = true;
    this.playUntil = Date.now() + 15000;
    this.emit('play-start');
    return true;
  }
  stopPlay() {
    if (!this.playing) return;
    this.playing = false;
    this.emit('play-end');
  }
  /** Feather passed close to the cat fast enough — a pounce. */
  pounce(): boolean {
    const now = Date.now();
    if (!this.playing || now - this.lastPounce < 700) return false;
    this.lastPounce = now;
    const st = this.s.care.stats;
    st.fun = clamp(st.fun + 7);
    st.rest = clamp(st.rest - 1.2);
    st.mood = clamp(st.mood + 2);
    this.s.care.trust = clamp(this.s.care.trust + 0.3);
    this.playUntil = Math.max(this.playUntil, now + 4000);
    if (st.fun >= 100) { this.toast(t.toast.playedEnough(this.s.cat.name), 'good'); this.stopPlay(); }
    return true;
  }

  collectGift(): Gift | null {
    const id = this.s.gifts.pending;
    if (!id) return null;
    this.s.gifts.pending = null;
    if (!this.s.gifts.found.includes(id)) this.s.gifts.found.push(id);
    this.s.care.trust = clamp(this.s.care.trust + 2);
    this.save();
    return GIFTS.find((g) => g.id === id) ?? null;
  }

  /** Debug helper to see a gift without waiting hours. */
  forceGift() {
    const pool = GIFTS.filter((g) => !this.s.gifts.found.includes(g.id));
    this.s.gifts.pending = (pool[0] ?? GIFTS[0]).id;
    this.emit('gift');
  }
}
