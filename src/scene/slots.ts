// The floor plan. A slot is a place where exactly one thing can stand (or hang); what is
// in each slot comes from the save (`room.slots`). Units and axes: docs/specs/01-scene.md —
// x to the viewer's right, z towards the viewer, the cat's home at the origin.
// Positions are chosen so that everything the cat uses stays in view on a narrow phone.

import type { Bounds, Obstacle, Pt } from './nav';

export const ROOM = {
  /** Half the width of the room: side walls at x = ±this. */
  halfWidth: 3,
  /** The back wall. */
  back: -5.5,
  /** How far the floor and side walls run towards (and past) the viewer. */
  front: 3,
  wallHeight: 9,
};

/** Where the cat may put its paws. */
export const WALKABLE: Bounds = { x0: -2.5, x1: 2.5, z0: -4.7, z1: 0.9 };

export type SlotId = 'bowl' | 'bed' | 'litter' | 'tree' | 'toys' | 'lamp' | 'plant' | 'rug' | 'shelf' | 'picture' | 'window';

export interface Slot extends Pt {
  /** floor: stands on the floor; wall: hangs on the back wall at height y. */
  on: 'floor' | 'wall';
  y?: number;
  /** Footprint radius; 0 = nothing to walk around (a rug, things on the wall). */
  r: number;
  /** Turn of the thing, radians about the vertical. */
  turn?: number;
  /** Where the cat stands to use it, relative to the slot. Absent: it goes to the slot itself. */
  stand?: Pt;
}

export const SLOTS: Record<SlotId, Slot> = {
  bowl: { on: 'floor', x: -1.35, z: 0.2, r: 0.3, stand: { x: 0.62, z: -0.62 } },   // the cat eats facing us, three-quarters
  bed: { on: 'floor', x: 1.65, z: -3.4, r: 0.85 },
  litter: { on: 'floor', x: -1.85, z: -3.9, r: 0.75, turn: 0.14 },
  tree: { on: 'floor', x: 2.1, z: -1.9, r: 0.7 },
  toys: { on: 'floor', x: 1.45, z: 0.3, r: 0.4 },
  lamp: { on: 'floor', x: 2.55, z: -5.0, r: 0.3 },
  plant: { on: 'floor', x: -2.55, z: -5.0, r: 0.38 },
  rug: { on: 'floor', x: 0, z: -1.1, r: 0 },
  shelf: { on: 'wall', x: -1.55, z: ROOM.back, y: 3.1, r: 0 },
  picture: { on: 'wall', x: -1.55, z: ROOM.back, y: 4.5, r: 0 },
  window: { on: 'wall', x: 0.95, z: ROOM.back, y: 3.5, r: 0 },
};

/**
 * Named places the game sends the cat to. sun: where the window's light falls on the floor
 * (the patch itself is not drawn yet); front: near the viewer, to meet the player; back: by
 * the back wall, where a greeting walk starts.
 */
export type Spot = 'home' | 'bowl' | 'bed' | 'play' | 'sun' | 'front' | 'back' | 'window' | 'litter';

export function spotAt(spot: Spot): Pt {
  if (spot === 'bowl') { const s = SLOTS.bowl; return { x: s.x + s.stand!.x, z: s.z + s.stand!.z }; }
  if (spot === 'bed') return SLOTS.bed;
  if (spot === 'play') return { x: 0.06, z: 0.03 };
  if (spot === 'sun') return { x: 0.45, z: -4.0 };
  if (spot === 'front') return { x: 0, z: 0.45 };
  if (spot === 'back') return { x: -0.3, z: -3.2 };
  if (spot === 'window') return { x: 0.85, z: -4.5 };     // on the floor under the window, looking up and out
  if (spot === 'litter') return SLOTS.litter;
  return { x: 0, z: 0 };
}

/** Where the cat stands to use a thing on the floor: just outside it, on the side towards the middle of the room. */
export function besideSlot(id: SlotId): Pt {
  const s = SLOTS[id], d = Math.hypot(s.x, s.z) || 1, gap = s.r + 0.35;
  return { x: s.x - (s.x / d) * gap, z: s.z - (s.z / d) * gap };
}

/** Footprints of everything standing in the room, given what the save has in each slot. */
export function obstaclesOf(filled: Readonly<Record<string, string | null | undefined>>): Obstacle[] {
  return (Object.keys(SLOTS) as SlotId[])
    .filter((id) => filled[id] && SLOTS[id].on === 'floor' && SLOTS[id].r > 0)
    .map((id) => ({ x: SLOTS[id].x, z: SLOTS[id].z, r: SLOTS[id].r }));
}
