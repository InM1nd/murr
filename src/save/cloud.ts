// Mirroring the save into a small remote key-value store (Telegram's cloud storage), so a
// game started on one phone continues on another. The local copy stays the one the game
// plays from; the cloud is consulted once at launch and written to now and then.
// Spec: docs/specs/07-save-platforms.md. No Telegram here: the store comes in as `Cloud`.

import { BACKUP_KEY, LEGACY_KEY, SAVE_KEY, type KV } from './store';

/** The remote store. Values are short (a few thousand characters), so the save is cut into parts. */
export interface Cloud {
  /** Missing keys are simply absent from the result. */
  get(keys: string[]): Promise<Record<string, string>>;
  set(key: string, value: string): Promise<void>;
}

/** Telegram allows 4096 characters per value; stay well inside. */
const PART = 3800;
export const META_KEY = 'save_meta';
export const partKey = (i: number) => `save_${i}`;

interface Meta { n: number; len: number; sum: string }

/** FNV-1a, as 8 hex digits: enough to notice a part that is stale or damaged. */
export function checksum(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return (h >>> 0).toString(16).padStart(8, '0');
}

export function split(json: string): { meta: string; parts: string[] } {
  const parts: string[] = [];
  for (let at = 0; at < json.length;) {
    let end = Math.min(json.length, at + PART);
    // never cut an emoji in half: a lone half may not survive the trip
    const c = json.charCodeAt(end);
    if (end < json.length && c >= 0xdc00 && c <= 0xdfff) end--;
    parts.push(json.slice(at, end));
    at = end;
  }
  const meta: Meta = { n: parts.length, len: json.length, sum: checksum(json) };
  return { meta: JSON.stringify(meta), parts };
}

/** Put the parts back together; null unless every part is there and the whole matches its checksum. */
export function join(meta: string | undefined, parts: Array<string | undefined>): string | null {
  let m: Meta;
  try { m = JSON.parse(meta ?? '') as Meta; } catch { return null; }
  if (!m || typeof m.n !== 'number' || m.n < 1 || parts.length < m.n) return null;
  const text = parts.slice(0, m.n).map((p) => p ?? '').join('');
  return text.length === m.len && checksum(text) === m.sum ? text : null;
}

/** When a stored save was last written; 0 if it cannot be told. */
export function stampOf(json: string | null): number {
  try { const t = (JSON.parse(json ?? '') as { updatedAt?: unknown }).updatedAt; return typeof t === 'number' ? t : 0; } catch { return 0; }
}

/**
 * Once, before the game loads its save: if the cloud holds a newer one, it replaces the
 * local copy (which is kept as a backup). A slow or broken cloud never holds the game up
 * for longer than `timeoutMs`.
 */
export async function pullCloud(cloud: Cloud, kv: KV, timeoutMs = 2500): Promise<'adopted' | 'kept'> {
  const fetchSave = async (): Promise<string | null> => {
    const meta = (await cloud.get([META_KEY]))[META_KEY];
    let n = 0;
    try { n = (JSON.parse(meta ?? '') as Meta).n; } catch { return null; }
    if (!(n >= 1 && n <= 200)) return null;
    const keys = Array.from({ length: n }, (_, i) => partKey(i));
    const got = await cloud.get(keys);
    return join(meta, keys.map((k) => got[k]));
  };
  let remote: string | null = null;
  try {
    remote = await Promise.race([fetchSave(), new Promise<null>((done) => setTimeout(() => done(null), timeoutMs))]);
  } catch { remote = null; }
  if (!remote) return 'kept';
  const local = kv.get(SAVE_KEY) ?? kv.get(LEGACY_KEY);
  if (stampOf(remote) <= stampOf(local)) return 'kept';
  try {
    if (local !== null) kv.set(BACKUP_KEY, local);
    kv.set(SAVE_KEY, remote);
  } catch { return 'kept'; }
  return 'adopted';
}

/**
 * Sends saves to the cloud, not more often than every `minGap` ms: the game saves every
 * few seconds, the cloud does not need to hear about each one. `flush` sends the latest
 * right away (when the game is being put away).
 */
export function createPusher(cloud: Cloud, now: () => number, minGap = 20000) {
  let latest: string | null = null, sent: string | null = null;
  let lastAt = -Infinity, busy = false;
  const send = async () => {
    if (busy || latest === null || latest === sent) return;
    busy = true;
    const json = latest;
    lastAt = now();
    try {
      const { meta, parts } = split(json);
      for (let i = 0; i < parts.length; i++) await cloud.set(partKey(i), parts[i]);
      await cloud.set(META_KEY, meta);      // last: until it lands, the old meta rejects the half-written parts
      sent = json;
    } catch { /* no network: the next save tries again */ }
    busy = false;
  };
  return {
    push(json: string) { latest = json; if (now() - lastAt >= minGap) void send(); },
    flush() { void send(); },
  };
}
