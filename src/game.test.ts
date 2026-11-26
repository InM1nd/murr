// Game.save() must reach the local storage on every platform, with or without a cloud mirror.
// The web app has no mirror, and an earlier `afterSave?.(writeSave(…))` silently wrote nothing there.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Game } from './game';
import { SAVE_KEY } from './save/store';

let stored: Map<string, string>;

beforeEach(() => {
  stored = new Map();
  vi.stubGlobal('location', { search: '' });
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => stored.get(k) ?? null,
    setItem: (k: string, v: string) => { stored.set(k, v); },
    removeItem: (k: string) => { stored.delete(k); },
  });
});
afterEach(() => { vi.unstubAllGlobals(); });

describe('touching the cat', () => {
  const make = () => { const said: string[] = []; const game = new Game((text) => said.push(text)); return { game, said }; };

  it('a tap makes it stop and look at you, unless it is asleep, cross or eating', () => {
    const { game } = make();
    expect(game.attend()).toBe(true);
    expect(game.activity?.kind).toBe('attend');
    expect(game.busy).toBe(true);
    game.s.care.asleep = true;
    expect(game.attend()).toBe(false);
  });

  it('stroking it while it looks at you turns into purring', () => {
    const { game } = make();
    game.attend();
    game.pet(5);
    expect(game.activity?.kind).toBe('purr');
  });

  it('it lets you pick it up with enough trust, and the game drives it while it is held', () => {
    const { game } = make();
    game.s.care.trust = 30;
    expect(game.hold()).toBe(true);
    expect(game.held).toBe(true);
    expect(game.busy).toBe(true);
    game.release();
    expect(game.held).toBe(false);
    expect(game.busy).toBe(false);
  });

  it('it refuses, and says why, with too little trust, when cross, or asleep', () => {
    const { game, said } = make();
    game.s.care.trust = 10;
    expect(game.hold()).toBe(false);
    game.s.care.trust = 60;
    game.pet(1000);                       // over-stroked: it scratches and is cross
    expect(game.hold()).toBe(false);
    game.activity = null;
    game.s.care.asleep = true;
    expect(game.hold()).toBe(false);
    expect(said).toHaveLength(3);
    expect(game.held).toBe(false);
  });
});

describe('feeding by filling the bowl (the 3D cat eats by itself)', () => {
  const make = (rnd = () => 0.5) => { const said: string[] = []; const game = new Game((text) => said.push(text), rnd); game.selfFeeding = false; return { game, said }; };

  it('fills the bowl without feeding the cat on the spot', () => {
    const { game } = make();
    game.s.care.stats.satiety = 30;
    game.feed();
    expect(game.s.care.bowl).toBe(1);
    expect(game.s.care.stats.satiety).toBe(30);
    expect(game.busy).toBe(false);
  });

  it('a full bowl is not filled again; a cat that is not hungry will eat later', () => {
    const { game, said } = make();
    game.s.care.stats.satiety = 80;
    game.feed();
    expect(said).toHaveLength(1);         // "will eat later"
    game.feed();
    expect(said).toHaveLength(2);         // "the bowl is full already"
  });

  it('called, it comes with a chance that grows with trust, and never when cross or asleep', () => {
    const low = make(() => 0.5).game, high = make(() => 0.5).game;
    low.s.care.trust = 30; high.s.care.trust = 70;
    expect(low.answersCall()).toBe(false);
    expect(high.answersCall()).toBe(true);
    high.s.care.stats.clean = 5;          // a dirty litter box makes it cross
    expect(high.answersCall()).toBe(false);
  });
});

describe('Game.save', () => {
  it('writes the save when nothing mirrors it (web app)', () => {
    const game = new Game(() => {});
    game.s.cat.name = 'Murchyk';
    game.save();
    const text = stored.get(SAVE_KEY);
    expect(text).toBeDefined();
    expect(JSON.parse(text!).cat.name).toBe('Murchyk');
  });

  it('hands the mirror exactly what it stored (Telegram)', () => {
    const game = new Game(() => {});
    const mirrored: string[] = [];
    game.afterSave = (json) => mirrored.push(json);
    game.save();
    expect(mirrored).toEqual([stored.get(SAVE_KEY)]);
  });

  it('a new game picks up what the last one saved', () => {
    const first = new Game(() => {});
    first.s.cat.name = 'Murchyk';
    first.s.care.stats.satiety = 42;
    first.save();
    const second = new Game(() => {});
    expect(second.isNew).toBe(false);
    expect(second.s.cat.name).toBe('Murchyk');
    expect(second.s.care.stats.satiety).toBeCloseTo(42, 0);
  });

  it('writes at most once per 2 s, catches up in update(), and saveNow() does not wait', () => {
    vi.useFakeTimers({ now: 1_000_000 });
    try {
      const game = new Game(() => {});
      let writes = 0;
      game.afterSave = () => { writes++; };
      game.save();
      game.s.cat.name = 'Murchyk';
      game.save();                        // inside the gap: owed, not written
      expect(writes).toBe(1);
      expect(JSON.parse(stored.get(SAVE_KEY)!).cat.name).not.toBe('Murchyk');
      vi.setSystemTime(1_002_000);
      game.update(16);
      expect(writes).toBe(2);
      expect(JSON.parse(stored.get(SAVE_KEY)!).cat.name).toBe('Murchyk');
      game.save();                        // right after a write: owed again
      game.saveNow();                     // put away: written at once
      expect(writes).toBe(3);
    } finally { vi.useRealTimers(); }
  });

  it('writes nothing over a save from a newer game', () => {
    stored.set(SAVE_KEY, JSON.stringify({ v: 999 }));
    const game = new Game(() => {});
    expect(game.locked).toBe(true);
    game.save();
    expect(stored.get(SAVE_KEY)).toBe(JSON.stringify({ v: 999 }));
  });
});
