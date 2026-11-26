// Game model: the care actions, moods and short activities on top of the needs simulation
// (needs.ts), and persistence. No graphics. Balance numbers come from src/data/care.ts.

import { AWAY, CLEAN, FEED, GIFT, LIGHT, MOODS, PET, PLAY, SCRATCH, TOUCH } from './data/care';
import { GIFTS, type Gift } from './data/gifts';
import { pickLang, setLang, t } from './i18n';
import { HOUR, clamp, giftWhileAway, simulateAway, tickNeeds } from './needs';
import { platform } from './platform';
import { STAT_KEYS, fresh, type SaveV2, type StatKey } from './save/schema';
import { clearSave, loadSave, writeSave } from './save/store';
import { createThrottle } from './save/throttle';

export { GIFTS, STAT_KEYS };
export type { Gift, StatKey };

export type Mood = 'calm' | 'hungry' | 'angry' | 'purr' | 'eat' | 'play' | 'sleep' | 'sleepy';
export type Pose = 'sit' | 'curl' | 'crouch';

/** attend: tapped, it stops and looks at you. */
type ActivityKind = 'eat' | 'purr' | 'angry' | 'attend';
interface Activity { kind: ActivityKind; until: number }

export type Toast = (text: string, kind?: 'info' | 'warn' | 'good') => void;

export class Game {
  s: SaveV2;
  /** The stored save belongs to a newer version of the game: nothing is written over it. */
  locked = false;
  /** Game-time multiplier, `?speed=60` makes one real minute = one hour. */
  speed: number;
  activity: Activity | null = null;
  playing = false;
  /** In the player's arms (the close-up). */
  held = false;
  /** Who eats what is put in the bowl: the game at once (the drawn cat), or the 3D cat by itself (see feed). */
  selfFeeding = true;
  playUntil = 0;
  overstim = 0; // petting over-stimulation, decays quickly
  lastPounce = 0;
  absentReport: string | null = null;
  /** Game hours the app was closed before this launch (0 if not long enough to count). */
  awayHours = 0;
  /** True on the very first launch (no save yet) — used for the intro card. */
  isNew = false;
  private listeners: Array<(ev: string) => void> = [];
  private writes = createThrottle(() => this.write());

  /** `rnd` gives numbers in [0, 1); tests pass their own to make gifts predictable. */
  constructor(private toast: Toast, private rnd: () => number = Math.random) {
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
  /** Called with the stored text after every write (used to mirror it to the cloud). */
  afterSave: ((json: string) => void) | null = null;
  /** Ask for a save: written at once, or within 2 s if the last write was too recent (spec 07). */
  save() { this.writes.request(Date.now()); }
  /** Write right now: the game is being put away or started over. */
  saveNow() { this.writes.flush(Date.now()); }
  private write() {
    if (this.locked) return;
    // The write stays a statement of its own: as the argument of `afterSave?.(…)` it would be
    // skipped whenever there is no mirror (the web app), since an optional call drops its arguments.
    const json = writeSave(platform.kv, this.s, Date.now());
    this.afterSave?.(json);
  }
  reset() { clearSave(platform.kv); this.locked = false; this.s = fresh(Date.now()); this.activity = null; this.playing = false; this.saveNow(); this.emit('reset'); }

  get day() { return Math.floor((Date.now() - this.s.cat.bornAt) / (24 * HOUR)) + 1; }

  // ---------- simulation ----------
  /** Simulate the time the app was closed. */
  private catchUp() {
    const now = Date.now();
    const away = simulateAway(this.s.care, (now - this.s.care.lastTick) * this.speed);
    if (away.noticed) {
      this.awayHours = away.hours;
      this.absentReport = away.hours >= AWAY.reportHours
        ? t.toast.away(away.hours) + (away.missed.length ? ' ' + t.toast.missed(this.s.cat.name) : '')
        : null;
      const gift = giftWhileAway(away.hours, this.s.care.trust, this.s.gifts, GIFTS, this.rnd);
      if (gift) this.s.gifts.pending = gift;
    }
    this.s.care.lastTick = now;
  }

  /** Called every animation frame with real elapsed ms. */
  update(realMs: number) {
    const now = Date.now();
    // Real clock drives the sim, so background tabs / sleeping phones catch up correctly.
    if (now - this.s.care.lastTick > AWAY.catchUpAfterMs) this.catchUp();
    else { tickNeeds(this.s.care, (now - this.s.care.lastTick) * this.speed); this.s.care.lastTick = now; }
    this.writes.poll(now);
    realMs = Math.min(realMs, 1000);
    this.overstim = Math.max(0, this.overstim - (realMs / 1000) * PET.calmPerSec);
    if (this.activity && now > this.activity.until) {
      this.activity = null;
      this.emit('activity-end');
    }
    if (this.playing && now > this.playUntil) this.stopPlay();
    // Food disappears from the bowl while eating.
    if (this.activity?.kind === 'eat') this.s.care.bowl = Math.max(0, this.s.care.bowl - realMs / FEED.eatMs);
  }

  // ---------- derived ----------
  get mood(): Mood {
    const st = this.s.care.stats;
    if (this.s.care.asleep) return 'sleep';
    if (this.activity?.kind === 'angry') return 'angry';
    if (this.activity?.kind === 'eat') return 'eat';
    if (this.playing) return 'play';
    if (this.activity?.kind === 'purr') return 'purr';
    if (st.satiety < MOODS.hungryBelow) return 'hungry';
    if (st.clean < MOODS.dirtyBelow || st.mood < MOODS.grumpyBelow) return 'angry';
    if (st.fun < MOODS.boredBelow && st.rest > MOODS.playNeedsRest) return 'play';
    if (st.rest < MOODS.sleepyBelow) return 'sleepy';
    return 'calm';
  }
  get pose(): Pose {
    const m = this.mood;
    return m === 'sleep' ? 'curl' : m === 'play' ? 'crouch' : 'sit';
  }
  /** Body-language warning: tail starts twitching before the cat snaps. */
  get twitchy() { return this.overstim > this.petLimit * PET.twitchAt; }
  get petLimit() { return PET.limit + this.s.care.trust * PET.limitPerTrust; }

  /** The game itself drives the cat now; its own activities (src/cat/activity.ts) wait. */
  get busy() { return this.s.care.asleep || this.activity !== null || this.playing || this.held; }

  // ---------- touching the cat ----------
  /** Tapped: it stops what it was doing and looks at you for a moment. False if it will not (asleep, cross). */
  attend(): boolean {
    if (this.s.care.asleep || this.activity?.kind === 'angry' || this.activity?.kind === 'eat' || this.playing) return false;
    this.act('attend', TOUCH.attendMs);
    return true;
  }
  /** Pick it up. It refuses, and says why, if it is asleep, cross, or does not trust you enough yet. */
  hold(): boolean {
    const name = this.s.cat.name;
    if (this.s.care.asleep) { this.toast(t.toast.asleep(name)); return false; }
    if (this.activity?.kind === 'angry' || this.mood === 'angry') { this.toast(t.toast.holdCross(name), 'warn'); return false; }
    if (this.s.care.trust < TOUCH.holdMinTrust) { this.toast(t.toast.holdTrust(name)); return false; }
    if (this.playing) this.stopPlay();
    this.activity = null;
    this.held = true;
    this.emit('hold');
    return true;
  }
  /** Put it down again. */
  release() {
    if (!this.held) return;
    this.held = false;
    this.emit('release');
  }

  // ---------- what the cat's own activities do (src/cat/activity.ts) ----------
  /** Lies down in its bed and sleeps, as if the lights had gone off. */
  fallAsleep() {
    if (this.s.care.asleep) return;
    this.s.care.asleep = true;
    this.activity = null;
    this.emit('sleep');
  }
  /** Eats `ms` worth of what is left in the bowl: a full bowl is as filling as a feed. */
  eatFromBowl(ms: number) {
    const eaten = Math.min(this.s.care.bowl, ms / FEED.eatMs);
    this.s.care.bowl -= eaten;
    this.s.care.stats.satiety = clamp(this.s.care.stats.satiety + FEED.satiety * eaten);
  }
  /** What an activity gives once it has run its course. */
  give(gives: Partial<Record<StatKey, number>>) {
    for (const k of STAT_KEYS) if (gives[k]) this.s.care.stats[k] = clamp(this.s.care.stats[k] + gives[k]!);
  }

  private act(kind: ActivityKind, ms: number) {
    this.activity = { kind, until: Date.now() + ms };
    this.emit('activity');
  }

  // ---------- actions ----------
  /**
   * Feeding. With the 3D cat (`selfFeeding` off) it only fills the bowl: the cat comes to eat
   * by itself when it is hungry (src/cat/activity.ts), or later. The drawn cat cannot walk to the
   * bowl, so it eats at once, as it always did.
   */
  feed() {
    if (!this.selfFeeding) return this.fillBowl();
    const st = this.s.care.stats;
    if (this.s.care.asleep) return this.toast(t.toast.asleepFood(this.s.cat.name));
    if (st.satiety > FEED.fullAbove) { this.toast(t.toast.full(this.s.cat.name)); return; }
    if (this.playing) this.stopPlay();
    this.s.care.bowl = 1;
    st.satiety = clamp(st.satiety + FEED.satiety);
    st.mood = clamp(st.mood + FEED.mood);
    this.s.care.trust = clamp(this.s.care.trust + FEED.trust);
    this.act('eat', FEED.eatMs);
    this.emit('feed');
  }
  private fillBowl() {
    const care = this.s.care, name = this.s.cat.name;
    if (care.bowl >= FEED.fullBowl) { this.toast(t.toast.bowlFull); return; }
    care.bowl = 1;
    care.stats.mood = clamp(care.stats.mood + FEED.mood);
    care.trust = clamp(care.trust + FEED.trust);
    if (!care.asleep && care.stats.satiety >= FEED.hungryFor) this.toast(t.toast.eatLater(name));
    this.emit('feed');
  }

  /** Called by a tap on the floor: does it come? Never when asleep or cross; otherwise the more it trusts you, the likelier. */
  answersCall(): boolean {
    if (this.s.care.asleep || this.activity?.kind === 'angry' || this.mood === 'angry') return false;
    return this.rnd() < this.s.care.trust * TOUCH.callChancePerTrust;
  }

  clean() {
    if (this.s.care.stats.clean > CLEAN.cleanAbove) return this.toast(t.toast.litterClean);
    this.s.care.stats.clean = 100;
    this.s.care.stats.mood = clamp(this.s.care.stats.mood + CLEAN.mood);
    this.emit('clean');
  }

  toggleLight() {
    this.s.care.lightsOn = !this.s.care.lightsOn;
    const st = this.s.care.stats;
    if (!this.s.care.lightsOn) {
      if (this.playing) this.stopPlay();
      if (st.rest < LIGHT.sleepyBelow) { this.s.care.asleep = true; this.activity = null; this.emit('sleep'); }
      else this.toast(t.toast.notSleepy(this.s.cat.name));
    } else if (this.s.care.asleep) {
      this.s.care.asleep = false;
      if (st.rest < LIGHT.grumpyBelow) {
        st.mood = clamp(st.mood + LIGHT.mood);
        this.act('angry', LIGHT.angryMs);
        this.toast(t.toast.wokeUp(this.s.cat.name), 'warn');
      }
      this.emit('wake');
    }
    this.emit('light');
  }

  /** Petting — `amount` is accumulated stroke intensity. Returns what happened. */
  pet(amount: number): 'purr' | 'scratch' | 'sleep' | 'warn' {
    const st = this.s.care.stats;
    if (this.s.care.asleep) { st.mood = clamp(st.mood + amount * PET.asleepMood); return 'sleep'; }
    if (this.activity?.kind === 'angry' || (st.mood < PET.grumpyMood && this.s.care.trust < PET.grumpyTrust)) {
      return this.scratch();
    }
    this.overstim += amount;
    if (this.overstim > this.petLimit) return this.scratch();
    st.mood = clamp(st.mood + amount * PET.mood);
    this.s.care.trust = clamp(this.s.care.trust + amount * PET.trust);
    if (!this.activity || this.activity.kind === 'purr' || this.activity.kind === 'attend') this.act('purr', PET.purrMs);
    return this.twitchy ? 'warn' : 'purr';
  }
  private scratch(): 'scratch' {
    this.overstim = 0;
    this.s.care.stats.mood = clamp(this.s.care.stats.mood + SCRATCH.mood);
    this.s.care.trust = clamp(this.s.care.trust + SCRATCH.trust);
    this.act('angry', SCRATCH.angryMs);
    this.emit('scratch');
    return 'scratch';
  }

  startPlay(): boolean {
    const st = this.s.care.stats;
    if (this.s.care.asleep) { this.toast(t.toast.asleep(this.s.cat.name)); return false; }
    if (st.rest < PLAY.minRest) { this.toast(t.toast.tooTired(this.s.cat.name)); return false; }
    if (st.satiety < PLAY.minSatiety) { this.toast(t.toast.feedFirst); return false; }
    this.activity = null;
    this.playing = true;
    this.playUntil = Date.now() + PLAY.ms;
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
    if (!this.playing || now - this.lastPounce < PLAY.pounceGapMs) return false;
    this.lastPounce = now;
    const st = this.s.care.stats;
    st.fun = clamp(st.fun + PLAY.fun);
    st.rest = clamp(st.rest + PLAY.rest);
    st.mood = clamp(st.mood + PLAY.mood);
    this.s.care.trust = clamp(this.s.care.trust + PLAY.trust);
    this.playUntil = Math.max(this.playUntil, now + PLAY.extendMs);
    if (st.fun >= 100) { this.toast(t.toast.playedEnough(this.s.cat.name), 'good'); this.stopPlay(); }
    return true;
  }

  collectGift(): Gift | null {
    const id = this.s.gifts.pending;
    if (!id) return null;
    this.s.gifts.pending = null;
    if (!this.s.gifts.found.includes(id)) this.s.gifts.found.push(id);
    this.s.care.trust = clamp(this.s.care.trust + GIFT.trust);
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
