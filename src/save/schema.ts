// The shape of a saved game, every version of it. Spec: docs/specs/07-save-platforms.md.
// Rules: a shape change that is not purely additive means a new version plus a migration
// (migrate.ts) plus a test on a real old save. Ids stored here (items, slots, coats) are forever.

export type StatKey = 'satiety' | 'fun' | 'clean' | 'rest' | 'mood';
export const STAT_KEYS: StatKey[] = ['satiety', 'fun', 'clean', 'rest', 'mood'];

/** The first format: everything flat, key `barsik.save.v1`. Kept only so it can be migrated. */
export interface SaveV1 {
  v: 1;
  name: string;
  bornAt: number;
  lastTick: number;
  stats: Record<StatKey, number>;
  trust: number;
  asleep: boolean;
  lightsOn: boolean;
  bowl: number;
  gifts: string[];
  pendingGift: string | null;
}

export type WearSlot = 'neck' | 'head' | 'face' | 'back' | 'tail';

export interface SaveV2 {
  v: 2;
  /** When this was last written: the newer copy wins when two devices disagree. */
  updatedAt: number;
  cat: { name: string; bornAt: number; coat: string; eyes: string; wear: Partial<Record<WearSlot, string>> };
  care: {
    lastTick: number;
    stats: Record<StatKey, number>;
    /** 0..100, slow — how much the cat tolerates and likes you. */
    trust: number;
    asleep: boolean;
    lightsOn: boolean;
    /** 0..1 food left in the bowl. */
    bowl: number;
    /** Supplies of things that refill themselves (auto-feeder portions and the like). */
    stock: Record<string, number>;
  };
  /** log: the last 50 changes of the balance, newest last (d = delta). */
  wallet: { fish: number; earned: number; log: Array<{ t: number; d: number; why: string }> };
  /** item id → how many are owned (1 for things that are not used up). */
  items: Record<string, number>;
  room: { slots: Record<string, string | null>; walls: string; floor: string };
  /** Days are local dates, 'YYYY-MM-DD'. */
  daily: { lastClaim: string | null; streak: number; questsDay: string; quests: Array<{ id: string; progress: number; done: boolean }> };
  games: { best: Record<string, number>; day: string; plays: Record<string, number> };
  gifts: { found: string[]; pending: string | null };
  /** lang null = follow the system language. */
  settings: { sound: boolean; haptics: boolean; quality: 'auto' | 'low' | 'mid' | 'high'; calm: boolean; lang: 'uk' | 'en' | null; notify: boolean };
  /** tutorial: the step reached; TUTORIAL_DONE once finished. */
  flags: { tutorial: number };
}

export type Save = SaveV2;
export const SAVE_VERSION = 2;
export const TUTORIAL_DONE = 100;

/** A brand-new game. */
export function fresh(now: number): SaveV2 {
  return {
    v: 2,
    updatedAt: now,
    cat: { name: '', bornAt: now, coat: 'coat-ginger', eyes: 'eyes-green', wear: {} },
    care: {
      lastTick: now,
      stats: { satiety: 70, fun: 60, clean: 90, rest: 80, mood: 75 },
      trust: 20, asleep: false, lightsOn: true, bowl: 0, stock: {},
    },
    wallet: { fish: 0, earned: 0, log: [] },
    items: {},
    room: {
      slots: {
        bowl: 'bowl-basic', bed: 'bed-basic', litter: 'litter-basic', lamp: 'lamp-basic', rug: 'rug-cream', window: 'window-basic',
        plant: 'plant-basic', shelf: 'shelf-basic', picture: 'picture-basic',
      },
      walls: 'walls-peach', floor: 'floor-terracotta',
    },
    daily: { lastClaim: null, streak: 0, questsDay: '', quests: [] },
    games: { best: {}, day: '', plays: {} },
    gifts: { found: [], pending: null },
    settings: { sound: true, haptics: true, quality: 'auto', calm: false, lang: null, notify: false },
    flags: { tutorial: 0 },
  };
}
