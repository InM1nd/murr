// Saves must survive every update of the game. These tests pin the promises of
// docs/specs/07-save-platforms.md: old saves migrate without loss, unknown data is kept,
// a save from the future is never overwritten, and only src/platform/ touches the browser's storage.

import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import v1 from './fixtures/v1.json';
import { fill, migrate } from './migrate';
import { fresh, TUTORIAL_DONE } from './schema';
import { BACKUP_KEY, clearSave, LEGACY_KEY, loadSave, SAVE_KEY, writeSave, type KV } from './store';

const NOW = 1_795_700_000_000;

function memory(init: Record<string, string> = {}): KV & { data: Record<string, string> } {
  const data = { ...init };
  return {
    data,
    get: (k) => (k in data ? data[k] : null),
    set: (k, v) => { data[k] = v; },
    remove: (k) => { delete data[k]; },
  };
}

describe('migration v1 → v2', () => {
  const m = migrate(v1, NOW);
  if (m.kind !== 'ok') throw new Error('fixture did not migrate');
  const s = m.save;

  it('keeps everything the player had', () => {
    expect(s.v).toBe(2);
    expect(s.cat.name).toBe('Мурзик');
    expect(s.cat.bornAt).toBe(v1.bornAt);
    expect(s.care.lastTick).toBe(v1.lastTick);
    expect(s.care.stats).toEqual(v1.stats);
    expect(s.care.trust).toBe(47);
    expect(s.care.asleep).toBe(true);
    expect(s.care.lightsOn).toBe(false);
    expect(s.care.bowl).toBe(0.35);
    expect(s.gifts).toEqual({ found: ['mouse', 'yarn', 'coin'], pending: 'shell' });
  });

  it('gives the new parts sensible starting values', () => {
    expect(s.cat.coat).toBe('coat-ginger');
    expect(s.room.slots.bowl).toBe('bowl-basic');
    expect(s.wallet.fish).toBe(100);
    expect(s.wallet.log).toEqual([{ t: NOW, d: 100, why: 'loyalty' }]);
    expect(s.flags.tutorial).toBe(TUTORIAL_DONE);
  });

  it('survives a v1 save with fields missing', () => {
    const broken = migrate({ v: 1, name: 'Кіт' }, NOW);
    expect(broken.kind).toBe('ok');
    if (broken.kind === 'ok') {
      expect(broken.save.cat.name).toBe('Кіт');
      expect(broken.save.care.stats.satiety).toBe(fresh(NOW).care.stats.satiety);
    }
  });
});

describe('reading a save', () => {
  it('fills in fields added after it was written and keeps ones it does not know', () => {
    const old = { ...fresh(NOW), fromTheFuture: { a: 1 } } as Record<string, unknown>;
    delete (old.settings as Record<string, unknown>).notify;
    (old.cat as Record<string, unknown>).hat = 'crown';
    const m = migrate(JSON.parse(JSON.stringify(old)), NOW);
    expect(m.kind).toBe('ok');
    if (m.kind !== 'ok') return;
    expect(m.save.settings.notify).toBe(false);
    expect((m.save as unknown as Record<string, unknown>).fromTheFuture).toEqual({ a: 1 });
    expect((m.save.cat as unknown as Record<string, unknown>).hat).toBe('crown');
  });

  it('replaces a value of the wrong kind with the default', () => {
    expect(fill({ n: 5, list: [1], on: true }, { n: 'five', list: 'x', on: 0 })).toEqual({ n: 5, list: [1], on: true });
  });

  it('rejects things that are not saves', () => {
    expect(migrate(null, NOW).kind).toBe('invalid');
    expect(migrate('hello', NOW).kind).toBe('invalid');
    expect(migrate({ name: 'x' }, NOW).kind).toBe('invalid');
    expect(migrate({ v: 0 }, NOW).kind).toBe('invalid');
  });
});

describe('store', () => {
  it('starts a new game when nothing is stored', () => {
    const kv = memory();
    const r = loadSave(kv, NOW);
    expect(r).toMatchObject({ isNew: true, locked: false });
    expect(kv.data).toEqual({});       // nothing is written until the game saves
  });

  it('migrates the old key once, keeps a backup, and reads the new key afterwards', () => {
    const text = JSON.stringify(v1);
    const kv = memory({ [LEGACY_KEY]: text });
    const first = loadSave(kv, NOW);
    expect(first.isNew).toBe(false);
    expect(first.save.cat.name).toBe('Мурзик');
    expect(kv.data[BACKUP_KEY]).toBe(text);
    expect(JSON.parse(kv.data[SAVE_KEY]).v).toBe(2);

    first.save.wallet.fish = 250;
    writeSave(kv, first.save, NOW + 5);
    const second = loadSave(kv, NOW + 10);
    expect(second.save.wallet.fish).toBe(250);     // the loyalty gift is not handed out twice
    expect(second.save.updatedAt).toBe(NOW + 5);
  });

  it('never overwrites a save written by a newer game', () => {
    const text = JSON.stringify({ v: 3, shiny: true });
    const kv = memory({ [SAVE_KEY]: text });
    const r = loadSave(kv, NOW);
    expect(r.locked).toBe(true);
    expect(kv.data).toEqual({ [SAVE_KEY]: text });
  });

  it('keeps an unreadable save as a backup and starts over', () => {
    const kv = memory({ [SAVE_KEY]: '{not json' });
    const r = loadSave(kv, NOW);
    expect(r.isNew).toBe(true);
    expect(kv.data[BACKUP_KEY]).toBe('{not json');
  });

  it('a reset does not bring the old save back', () => {
    const kv = memory({ [LEGACY_KEY]: JSON.stringify(v1) });
    loadSave(kv, NOW);
    clearSave(kv);
    expect(loadSave(kv, NOW).isNew).toBe(true);
    expect(kv.data[BACKUP_KEY]).toBeDefined();
  });
});

describe('platform boundary', () => {
  it('only src/platform/ touches storage, vibration and Telegram directly', () => {
    const root = join(__dirname, '..');
    const offenders: string[] = [];
    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        const path = join(dir, name);
        if (statSync(path).isDirectory()) { if (name !== 'platform') walk(path); continue; }
        if (!/\.ts$/.test(name) || /\.test\.ts$/.test(name)) continue;
        if (/\blocalStorage\b|navigator\.vibrate|window\.Telegram/.test(readFileSync(path, 'utf8'))) offenders.push(path.slice(root.length + 1));
      }
    };
    walk(root);
    expect(offenders).toEqual([]);
  });
});
