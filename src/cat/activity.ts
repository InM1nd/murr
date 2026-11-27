// The cat's own life between the player's touches: the brain (brain.ts) picks an activity,
// and the activity runs as a small state machine — go there → enter the pose → do it → exit.
// When the game takes over (asleep, eating after a feed, purring, angry, chasing the feather)
// the activity is interrupted at once and the brain decides again the moment it is free.
// No graphics here: the cat's body and the game come in through the narrow Body and Host
// interfaces, and time and randomness are parameters, so a day of the cat's life is tested
// in milliseconds. Spec: docs/specs/02-cat-behaviour.md.

import { ACTIVITIES, BRAIN, PHASE, type ActivityId } from '../data/activities';
import { MOODS } from '../data/care';
import type { Care } from '../needs';
import { CLEARANCE, type Pt } from '../scene/nav';
import { besideSlot, obstaclesOf, SLOTS, spotAt, WALKABLE } from '../scene/slots';
import type { StatKey } from '../save/schema';
import { decide, freshMemory, type Choice, type Situation } from './brain';
import type { Gait } from './motion/pace';
import type { PoseName } from './poses';

/** How the cat holds itself while it is not walking. */
export interface ActLook {
  pose: PoseName;
  /** Turn of the body: a number (radians, 0 = facing the viewer), 'keep' the way it walked, or a point to face. */
  yaw?: number | 'keep' | Pt;
  closed?: number;
  happy?: number;
  tail?: number;
  /** Hop now and then where it stands (playing with a toy). */
  hops?: boolean;
  /** Little things it does now and then while it holds the pose (clips made from that pose: moves.py ONCE). */
  moves?: string[];
}

/** The cat's body as the activities see it (Cat3DView implements it). */
export interface Body {
  /** Walk there, round the furniture; `how`: true = run all the way, or a gait (a trot when called); else it walks, and runs a long way. */
  goTo(p: Pt, how?: boolean | Gait): void;
  /** Be there at once (before anyone sees the cat). */
  place(p: Pt): void;
  readonly walking: boolean;
  readonly at: Pt;
  /** null: the game's mood decides the pose, as while the game has taken over. */
  act(look: ActLook | null): void;
}

/** The game as the activities see it (Game implements it). */
export interface Host {
  readonly s: { care: Care; room: { slots: Readonly<Record<string, string | null | undefined>> } };
  /** The game is driving the cat right now (asleep, eating after a feed, purring, angry, playing). */
  readonly busy: boolean;
  fallAsleep(): void;
  eatFromBowl(ms: number): void;
  give(gives: Partial<Record<StatKey, number>>): void;
}

/**
 * What the brain needs to know that the activities cannot tell by themselves; the activities
 * add what they remember (when the cat woke, ate, used the box, whether a greeting is owed).
 */
export type World = Omit<Situation, 'sinceWake' | 'greetDue' | 'sinceMeal' | 'sinceLitter'> & {
  /** The game has the cat eating (after a feed). */
  eating: boolean;
};

export type Phase = 'go' | 'enter' | 'loop' | 'exit';

const LOOKS: Record<ActivityId, ActLook> = {
  sit: { pose: 'sit', moves: ['earscratch'] },
  wander: { pose: 'stand', yaw: 'keep' },
  stretch: { pose: 'stretch', yaw: 'keep' },
  sunnap: { pose: 'side', closed: 1, yaw: -0.95, tail: 0.05 },       // on its side in the sun
  eat: { pose: 'eat', yaw: SLOTS.bowl, happy: 1 },
  sleep: { pose: 'stand', yaw: 'keep' },
  greet: { pose: 'sit', yaw: 0, happy: 1, tail: 0.9 },
  groom: { pose: 'groom', yaw: 0.35 },
  window: { pose: 'watch', yaw: Math.PI, tail: 0.35 },          // its back to the room, the tail swaying
  scratch: { pose: 'scratch', yaw: SLOTS.tree },
  'solo-play': { pose: 'bow', yaw: SLOTS.toys, tail: 0.8, hops: true, moves: ['bat'] },
  beg: { pose: 'beg', yaw: 0, tail: 0.5 },                       // facing the player
  litter: { pose: 'squat', yaw: 0.4, tail: 0.1, moves: ['dig'] },   // crouched, then it buries it
  zoomies: { pose: 'stand', yaw: 'keep' },
  come: { pose: 'sit', yaw: 0, tail: 0.7 },                     // sits where it was called, looking at you
  loaf: { pose: 'loaf', yaw: 0.3, tail: 0.1 },
  belly: { pose: 'belly', yaw: 0.2, happy: 1, tail: 0.3 },         // rolled over by your feet: trust
};

/** Does this activity treat a lack of `stat`? (Zoomies need fun the other way round: they treat nothing.) */
function treats(id: ActivityId, stat: StatKey): boolean {
  const n = ACTIVITIES[id].need;
  return !!n && n.stat === stat && n.full > n.empty;
}
const WALK: ActLook = { pose: 'stand', yaw: 'keep' };

export interface LifeState {
  id: ActivityId | null;
  phase: Phase | null;
  /** The last decision's candidates, best first. */
  scores: Choice['scores'];
  /** Where the cat is heading. */
  target: Pt | null;
}

export function createLife(rnd: () => number) {
  const mem = freshMemory();
  let phase: Phase | null = null, phaseUntil = 0, endAt = 0, loopFrom = 0, nextDecide = 0, lastNow = 0;
  let target: Pt | null = null, queued: ActivityId | null = null, scores: Choice['scores'] = [];
  let lastWake = -Infinity, lastMeal = -Infinity, lastLitter = -Infinity, wasAsleep = false, greetDue = false;
  /** The far corners still ahead in a zoomies dash. */
  let legs: Pt[] = [];
  /** Where the player called it to; and whether to choose again at once (something changed: the bowl was filled). */
  let calledTo: Pt = spotAt('home'), decideNow = false;

  const between = ([a, b]: [number, number]) => a + rnd() * (b - a);
  const situation = (w: World, now: number): Situation => ({
    ...w, sinceWake: now - lastWake, greetDue, sinceMeal: now - lastMeal, sinceLitter: now - lastLitter,
  });

  /** A random spot of the floor away from the furniture and at least `far` from where the cat stands. */
  function wanderPoint(from: Pt, slots: Host['s']['room']['slots'], far = 1.2): Pt {
    const obs = obstaclesOf(slots), pad = 0.4;
    for (let i = 0; i < 24; i++) {
      const p = { x: WALKABLE.x0 + pad + rnd() * (WALKABLE.x1 - WALKABLE.x0 - 2 * pad), z: WALKABLE.z0 + pad + rnd() * (WALKABLE.z1 - WALKABLE.z0 - 2 * pad) };
      if (Math.hypot(p.x - from.x, p.z - from.z) < far) continue;
      if (obs.some((o) => Math.hypot(p.x - o.x, p.z - o.z) < o.r + CLEARANCE + 0.1)) continue;
      return p;
    }
    return spotAt('home');
  }

  function placeFor(id: ActivityId, body: Body, host: Host): Pt {
    switch (id) {
      case 'wander': return wanderPoint(body.at, host.s.room.slots);
      case 'sunnap': return spotAt('sun');
      case 'eat': return spotAt('bowl');
      case 'sleep': return spotAt('bed');
      case 'greet': return spotAt('front');
      case 'belly': return spotAt('front');     // by the player's feet
      case 'window': return spotAt('window');
      case 'scratch': return besideSlot('tree');
      case 'solo-play': return besideSlot('toys');
      case 'beg': return spotAt('bowl');
      case 'litter': return spotAt('litter');
      case 'come': return calledTo;
      case 'zoomies': {
        // a run of far corners, each well away from the last
        legs = [];
        let from = body.at;
        for (let k = 0; k < BRAIN.zoomiesLegs; k++) legs.push((from = wanderPoint(from, host.s.room.slots, 2.2)));
        return legs.shift()!;
      }
      default: return body.at;
    }
  }

  function start(id: ActivityId, now: number, body: Body, host: Host) {
    mem.current = id; mem.startedAt = now;
    endAt = between(ACTIVITIES[id].ms);       // a length for now; turned into a time once it starts
    target = placeFor(id, body, host);
    // zoomies are a dash; called, it trots over, glad to come
    body.goTo(target, id === 'zoomies' ? true : id === 'come' ? 'trot' : undefined);
    body.act(WALK);
    phase = 'go';
    nextDecide = now + between(BRAIN.decideMs);
  }

  /** The current activity is over: remember when, and pay what it gives if it ran its course. */
  function end(now: number, host: Host, completed: boolean) {
    const id = mem.current;
    if (!id) return;
    mem.endedAt[id] = now;
    if (completed && ACTIVITIES[id].gives) host.give(ACTIVITIES[id].gives!);
    // a nap, however short, ends in waking up (and a stretch); the greeting is owed until it is done
    if (id === 'sunnap' && (phase === 'enter' || phase === 'loop')) lastWake = now;
    if (id === 'greet') greetDue = false;
    // a visit to the box counts once the cat has sat down in it (then it washes, and does not go back at once)
    if (id === 'litter' && (phase === 'enter' || phase === 'loop')) lastLitter = now;
    mem.current = null; phase = null; target = null; legs = [];
  }

  function choose(w: World, now: number, body: Body, host: Host) {
    const c = decide(situation(w, now), mem, now, rnd);
    scores = c?.scores ?? [];
    if (c) start(queued ?? c.id, now, body, host);
    queued = null;
  }

  /** Leave the current activity through its exit pose and take up `next` (or a fresh choice) after. */
  function leave(now: number, body: Body, host: Host, next: ActivityId | null) {
    end(now, host, false);
    queued = next;
    phase = 'exit'; phaseUntil = now + PHASE.exitMs;
    body.act(WALK);
    body.goTo(body.at);
  }

  /** Is some stat critical while the current activity does nothing for it, and another would? */
  function critical(w: World, now: number): boolean {
    const id = mem.current;
    if (!id) return false;
    const low = (Object.keys(w.stats) as StatKey[]).filter((k) => w.stats[k] < BRAIN.critical);
    if (!low.length || low.some((k) => treats(id, k))) return false;
    const c = decide(situation(w, now), mem, now, () => 0.5);
    return !!c && c.id !== id && low.some((k) => treats(c.id, k));
  }

  return {
    /**
     * Once, when the cat first appears: a plausible state for how the player left it
     * (spec 02, "Пока игрока нет"). Asleep, the game shows it in bed; hungry, it waits by
     * the bowl; after a long absence it walks up to greet the player.
     */
    begin(w: World, awayHours: number, now: number, body: Body, host: Host) {
      wasAsleep = w.asleep;
      if (w.asleep) return;
      if (w.stats.satiety < MOODS.hungryBelow) {
        body.place(spotAt('bowl'));
        start(w.bowl <= BRAIN.bowlEmpty ? 'beg' : 'eat', now, body, host);
        return;
      }
      if (awayHours >= BRAIN.greetAfterHours) { greetDue = true; body.place(spotAt('back')); }
    },

    update(now: number, w: World, host: Host, body: Body) {
      const dt = Math.max(0, now - lastNow);
      lastNow = now;
      if (w.eating) lastMeal = now;
      if (host.busy) {
        if (mem.current) end(now, host, false);
        phase = null; queued = null; target = null;
        wasAsleep = w.asleep;
        body.act(null);
        return;
      }
      if (wasAsleep && !w.asleep) lastWake = now;
      wasAsleep = w.asleep;

      if (!phase) { choose(w, now, body, host); return; }
      const id = mem.current;

      if (phase === 'exit') {
        if (now >= phaseUntil) choose(w, now, body, host);
        return;
      }
      // a new choice now and then — but not before the activity's minimum time (only a critical need cuts in sooner)
      const settled = id !== null && now - mem.startedAt >= ACTIVITIES[id].ms[0];
      if (id && (phase === 'go' || phase === 'loop') && ((now >= nextDecide && settled) || decideNow || critical(w, now))) {
        decideNow = false;
        nextDecide = now + between(BRAIN.decideMs);
        const c = decide(situation(w, now), mem, now, rnd);
        if (c) scores = c.scores;
        if (c && c.id !== id) { leave(now, body, host, c.id); return; }
      }
      if (!id) return;

      if (phase === 'go') {
        if (body.walking) return;
        if (id === 'sleep') { end(now, host, true); host.fallAsleep(); return; }
        if (id === 'zoomies') {
          // on to the next corner; the dash is the whole activity, so it ends with the last one
          const next = legs.shift();
          if (next) { target = next; body.goTo(next, true); return; }
          end(now, host, true);
          phase = 'exit'; phaseUntil = now + PHASE.exitMs;
          return;
        }
        phase = 'enter'; phaseUntil = now + PHASE.enterMs; loopFrom = now;
        // the length counts from here, except for a stroll, which is mostly the walk itself
        endAt = id === 'wander' ? Math.max(mem.startedAt + endAt, now + PHASE.enterMs + 800) : now + endAt;
        body.act(LOOKS[id]);
        return;
      }
      if (phase === 'enter') { if (now >= phaseUntil) phase = 'loop'; return; }

      // loop
      if (id === 'eat') {
        lastMeal = now;
        host.eatFromBowl(dt);
        if (host.s.care.bowl <= BRAIN.bowlEmpty) endAt = Math.min(endAt, now);
      }
      if (now >= endAt && now - loopFrom >= PHASE.enterMs) {
        end(now, host, true);
        phase = 'exit'; phaseUntil = now + PHASE.exitMs;
        body.act(WALK);
      }
    },

    /** Something in the room changed (the bowl was filled): choose again now, whatever the cat is doing. */
    nudge() { decideNow = true; },

    /** Called by a tap on the floor: walk there and sit, looking at the player. (Whether it obeys is the game's call.) */
    come(p: Pt, now: number, body: Body, host: Host) {
      if (host.busy) return false;
      calledTo = p;
      end(now, host, false);
      start('come', now, body, host);
      return true;
    },

    /** Debug: take up this activity now, whatever the brain thinks. */
    force(id: ActivityId, now: number, body: Body, host: Host) {
      if (host.busy) return false;
      end(now, host, false);
      start(id, now, body, host);
      return true;
    },

    state(): LifeState {
      return { id: mem.current, phase, scores, target };
    },
  };
}

export type Life = ReturnType<typeof createLife>;
