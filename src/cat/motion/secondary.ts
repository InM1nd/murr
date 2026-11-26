// What makes the cat look alive between and during its poses — the parts that do not follow
// the body rigidly (animation's "anticipation", "follow-through" and "overlap"):
//   - before it turns, the head turns that way first; the body leans into the turn;
//   - the tail and ears lag behind turns and starts, swing past and settle;
//   - standing or sitting still, it shifts its weight a little and swivels an ear now and then.
// Out come extra turns for bones (radians about x, y, z), added on top of the clips by Cat3D.
// Time and randomness come in as parameters.

import { follow, spring } from './spring';

export type Turns = Record<string, [number, number, number]>;

export interface Motion {
  dt: number;
  /** The body's turn now and the turn it is heading for (radians). */
  yaw: number; yawTarget: number;
  /** How fast it moves over the floor (units / s). */
  speed: number;
  /** Tail bone names, root to tip. */
  tails: string[];
  /** Lying or asleep: hardly any of this. */
  still: boolean;
}

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

export function createSecondary(rnd: () => number = Math.random) {
  const head = spring(), lean = spring(), tail = spring(), tailLift = spring(), ears = spring();
  const earL = spring(), earR = spring();
  let lastYaw: number | null = null, lastSpeed = 0, t = 0;
  let swivelAt = 2, swivel: [number, number] = [0, 0], swivelUntil = 0;

  return function apply(out: Turns, m: Motion) {
    const { dt } = m;
    if (dt <= 0) return;
    t += dt;
    const turn = (b: string, x: number, y = 0, z = 0) => { const r = (out[b] ??= [0, 0, 0]); r[0] += x; r[1] += y; r[2] += z; };
    const yawRate = lastYaw === null ? 0 : wrap(m.yaw - lastYaw) / dt;
    const accel = (m.speed - lastSpeed) / dt;
    lastYaw = m.yaw; lastSpeed = m.speed;
    const k = m.still ? 0.2 : 1;

    // anticipation: the head is already turned where the body is going
    const ahead = Math.max(-1.2, Math.min(1.2, wrap(m.yawTarget - m.yaw)));
    const h = follow(head, ahead, dt, 3, 0.8) * k;
    turn('neck', 0, h * 0.32);
    turn('head', 0, h * 0.18);

    // the body leans into a turn, more at speed
    const l = follow(lean, Math.max(-0.12, Math.min(0.12, -yawRate * 0.05 * Math.min(1, m.speed))), dt, 2.2, 0.7) * k;
    turn('root', 0, 0, l);

    // the tail lags behind the turn and swings past; it streams back a little when the cat sets off
    const ty = follow(tail, Math.max(-0.6, Math.min(0.6, -yawRate * 0.18)), dt, 1.4, 0.35) * k;
    const tl = follow(tailLift, Math.max(-0.3, Math.min(0.3, -accel * 0.04)), dt, 1.8, 0.45) * k;
    m.tails.forEach((b, i) => { const f = (i + 1) / m.tails.length; turn(b, tl * f * 0.6, ty * f * 0.9); });

    // ears fold back a touch when it sets off, and swivel to a sound now and then
    const e = follow(ears, Math.max(0, Math.min(0.5, accel * 0.06)), dt, 4, 0.5);
    if (t > swivelAt) {
      swivel = [(rnd() - 0.5) * 0.9, (rnd() - 0.5) * 0.9];
      swivelUntil = t + 0.8 + rnd() * 1.2;
      swivelAt = t + 4 + rnd() * 7;
    }
    const live = t < swivelUntil ? swivel : [0, 0];
    turn('earL', e, follow(earL, live[0], dt, 3, 0.6));
    turn('earR', e, follow(earR, live[1], dt, 3, 0.6));

    // standing or sitting still, the weight shifts slowly from side to side
    const idle = Math.max(0, 1 - m.speed * 2) * k;
    turn('root', 0, 0, Math.sin(t * 0.9) * 0.018 * idle);
    turn('chest', 0, Math.sin(t * 0.55 + 1) * 0.02 * idle);
  };
}

export type Secondary = ReturnType<typeof createSecondary>;
