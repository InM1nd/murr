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
