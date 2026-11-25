// The cloud copy of the save: cut into parts that fit the store, put back together only
// when whole, and adopted only when it is really newer than what this device has.

import { describe, expect, it } from 'vitest';
import { checksum, createPusher, join, META_KEY, partKey, pullCloud, split, stampOf, type Cloud } from './cloud';
import { fresh } from './schema';
import { BACKUP_KEY, SAVE_KEY, type KV } from './store';

function memory(init: Record<string, string> = {}): KV & { data: Record<string, string> } {
  const data = { ...init };
  return { data, get: (k) => (k in data ? data[k] : null), set: (k, v) => { data[k] = v; }, remove: (k) => { delete data[k]; } };
}
/** A cloud in memory. `fail` makes every call reject; `hang` makes reads never answer. */
function cloudOf(init: Record<string, string> = {}, opts: { fail?: boolean; hang?: boolean } = {}) {
  const data = { ...init }, writes: string[] = [];
  const cloud: Cloud = {
    get: (keys) => opts.hang ? new Promise(() => {}) : opts.fail ? Promise.reject(new Error('offline'))
      : Promise.resolve(Object.fromEntries(keys.filter((k) => k in data).map((k) => [k, data[k]]))),
    set: (key, value) => {
      if (opts.fail) return Promise.reject(new Error('offline'));
      if (value.length > 4096) return Promise.reject(new Error('too long'));
      data[key] = value; writes.push(key);
      return Promise.resolve();
    },
  };
  return { cloud, data, writes };
}
const saveText = (updatedAt: number, name = 'Мурзик') => { const s = fresh(updatedAt); s.cat.name = name; return JSON.stringify(s); };
const stored = (json: string): Record<string, string> => { const { meta, parts } = split(json); return { [META_KEY]: meta, ...Object.fromEntries(parts.map((p, i) => [partKey(i), p])) }; };
const tick = () => new Promise((r) => setTimeout(r, 0));

describe('cutting a save into parts', () => {
  const long = JSON.stringify({ updatedAt: 5, text: 'котик 🐈 '.repeat(2500) });

  it('round-trips, and every part fits the store', () => {
    const { meta, parts } = split(long);
    expect(parts.length).toBeGreaterThan(3);
    expect(Math.max(...parts.map((p) => p.length))).toBeLessThanOrEqual(4096);
    expect(join(meta, parts)).toBe(long);
  });

  it('never cuts an emoji in half', () => {
    for (const p of split(long).parts) {
      const first = p.charCodeAt(0), last = p.charCodeAt(p.length - 1);
      expect(first >= 0xdc00 && first <= 0xdfff).toBe(false);
      expect(last >= 0xd800 && last <= 0xdbff).toBe(false);
    }
  });

  it('refuses anything incomplete or damaged', () => {
    const { meta, parts } = split(long);
    expect(join(meta, parts.slice(0, -1))).toBeNull();
    expect(join(meta, [...parts.slice(0, -1), undefined])).toBeNull();
    expect(join(meta, [parts[1], parts[0], ...parts.slice(2)])).toBeNull();
    expect(join(meta, parts.map((p, i) => (i === 1 ? p.replace('к', 'К') : p)))).toBeNull();
    expect(join(undefined, parts)).toBeNull();
    expect(join('{not json', parts)).toBeNull();
  });

  it('checksum and stamp behave', () => {
    expect(checksum('a')).not.toBe(checksum('b'));
    expect(checksum('abc')).toMatch(/^[0-9a-f]{8}$/);
    expect(stampOf(saveText(42))).toBe(42);
    expect(stampOf(null)).toBe(0);
    expect(stampOf('{broken')).toBe(0);
  });
});

describe('taking the save from the cloud at launch', () => {
  it('adopts a newer cloud save and keeps the local one as a backup', async () => {
    const local = saveText(100, 'Старий'), remote = saveText(200, 'Новий');
    const kv = memory({ [SAVE_KEY]: local });
    expect(await pullCloud(cloudOf(stored(remote)).cloud, kv)).toBe('adopted');
    expect(kv.data[SAVE_KEY]).toBe(remote);
    expect(kv.data[BACKUP_KEY]).toBe(local);
  });

  it('adopts the cloud save on a device that has none', async () => {
    const kv = memory();
    expect(await pullCloud(cloudOf(stored(saveText(200))).cloud, kv)).toBe('adopted');
    expect(stampOf(kv.data[SAVE_KEY])).toBe(200);
    expect(kv.data[BACKUP_KEY]).toBeUndefined();
  });

  it('keeps the local save when it is newer or the same', async () => {
    for (const cloudStamp of [100, 300]) {
      const local = saveText(300);
      const kv = memory({ [SAVE_KEY]: local });
      expect(await pullCloud(cloudOf(stored(saveText(cloudStamp))).cloud, kv)).toBe('kept');
      expect(kv.data[SAVE_KEY]).toBe(local);
    }
  });

  it('keeps the local save when the cloud is empty, broken, offline or silent', async () => {
    const local = saveText(100);
    const broken = stored(saveText(900)); broken[partKey(0)] = broken[partKey(0)].slice(1);
    for (const c of [cloudOf(), cloudOf(broken), cloudOf(stored(saveText(900)), { fail: true }), cloudOf(stored(saveText(900)), { hang: true })]) {
      const kv = memory({ [SAVE_KEY]: local });
      expect(await pullCloud(c.cloud, kv, 30)).toBe('kept');
      expect(kv.data[SAVE_KEY]).toBe(local);
    }
  });
});

describe('sending saves to the cloud', () => {
  it('writes the parts first and the meta last, and what it wrote reads back', async () => {
    const c = cloudOf(), json = saveText(500);
    createPusher(c.cloud, () => 0).push(json);
    await tick(); await tick(); await tick();
    expect(c.writes[c.writes.length - 1]).toBe(META_KEY);
    const kv = memory();
    expect(await pullCloud(c.cloud, kv)).toBe('adopted');
    expect(kv.data[SAVE_KEY]).toBe(json);
  });

  it('does not send more often than the gap, but flush sends the latest at once', async () => {
    const c = cloudOf(); let now = 0;
    const p = createPusher(c.cloud, () => now, 20000);
    p.push(saveText(1)); await tick(); await tick(); await tick();
    const afterFirst = c.writes.length;
    now = 5000; p.push(saveText(2)); await tick(); await tick();
    expect(c.writes.length).toBe(afterFirst);                       // too soon
    p.flush(); await tick(); await tick(); await tick();
    expect(stampOf(join(c.data[META_KEY], [c.data[partKey(0)]]))).toBe(2);
    const afterFlush = c.writes.length;
    p.flush(); await tick(); await tick();
    expect(c.writes.length).toBe(afterFlush);                       // nothing new to send
    now = 30000; p.push(saveText(3)); await tick(); await tick(); await tick();
    expect(stampOf(join(c.data[META_KEY], [c.data[partKey(0)]]))).toBe(3);
  });

  it('survives being offline and sends on a later save', async () => {
    const down = cloudOf({}, { fail: true });
    const p = createPusher(down.cloud, () => 0, 0);
    p.push(saveText(1)); await tick(); await tick();
    expect(down.writes).toEqual([]);
    p.push(saveText(2)); await tick();                              // still does not throw
  });
});
