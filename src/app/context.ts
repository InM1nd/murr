// What the parts of the running game share: the main objects, built once in main.ts,
// and the handful of values that more than one part reads and writes.

import type { CatView } from '../cat';
import type { Game } from '../game';
import type { Hud } from '../hud';
import type { Room, Weather } from '../room';
import type { ArtManifest } from './art';

export interface Shared {
  /** Where the feather toy is, in stage units. */
  toy: { x: number; y: number };
  /** How fast the toy is being moved: a quick pass near the cat triggers a pounce. */
  toyVel: number;
  /** When the pointer last moved (performance.now()). */
  lastPointer: number;
  /** Pounces in a row, and when the last one was. */
  combo: number;
  lastPounceAt: number;
  /** Until then the bowl is shown empty: the kibble is still pouring in. */
  bowlHold: number;
  weather: Weather;
  /** Optional painted art, once its manifest has loaded. */
  art: ArtManifest;
}

export interface Ctx {
  app: HTMLElement;
  scene: HTMLElement;
  params: URLSearchParams;
  /** '3d' (default), '2d' (painted pictures) or 'svg' (the drawn cat). */
  catMode: string;
  game: Game;
  room: Room;
  cat: CatView;
  hud: Hud;
  shared: Shared;
}

export const rand = (a: number, b: number) => a + Math.random() * (b - a);
export const pick = <T,>(a: T[]) => a[Math.floor(Math.random() * a.length)];
