// Reading and writing the save through whatever key-value storage the platform gives us.
// The local copy is read synchronously at start so the game opens at once.

import { migrate } from './migrate';
import { fresh, type SaveV2 } from './schema';

/** The smallest storage the game needs. Implemented in src/platform/. */
export interface KV {
  get(key: string): string | null;
  set(key: string, value: string): void;
  remove(key: string): void;
}

export const SAVE_KEY = 'barsik.save';
/** Where the first version kept its save. Read once, to migrate it. */
export const LEGACY_KEY = 'barsik.save.v1';
/** The untouched text of the last save that had to be migrated or could not be read. */
export const BACKUP_KEY = 'barsik.save.backup';

export interface Loaded {
  save: SaveV2;
  /** No save was found: this is the first launch. */
  isNew: boolean;
  /** The stored save comes from a newer game: play on a blank one in memory and write nothing. */
  locked: boolean;
}

export function loadSave(kv: KV, now: number): Loaded {
  const text = kv.get(SAVE_KEY) ?? kv.get(LEGACY_KEY);
  if (text === null) return { save: fresh(now), isNew: true, locked: false };
  let parsed: unknown;
  try { parsed = JSON.parse(text); } catch { parsed = null; }
  const m = migrate(parsed, now);
  if (m.kind === 'future') return { save: fresh(now), isNew: false, locked: true };
  if (m.kind === 'invalid') {
    kv.set(BACKUP_KEY, text);       // unreadable, but it is the player's: keep it
    return { save: fresh(now), isNew: true, locked: false };
  }
  if (m.from !== m.save.v) {
    kv.set(BACKUP_KEY, text);
    writeSave(kv, m.save, now);
  }
  return { save: m.save, isNew: false, locked: false };
}

/** Returns the text that was stored, for whoever mirrors it elsewhere. */
export function writeSave(kv: KV, save: SaveV2, now: number): string {
  save.updatedAt = now;
  const json = JSON.stringify(save);
  try { kv.set(SAVE_KEY, json); } catch { /* storage full or blocked: the game goes on */ }
  return json;
}

/** Start over. The backup is left alone. */
export function clearSave(kv: KV): void {
  kv.remove(SAVE_KEY);
  kv.remove(LEGACY_KEY);
}
