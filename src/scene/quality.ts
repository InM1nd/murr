// How much the 3D scene is allowed to cost, and who decides. Three tiers; on "auto" the
// governor watches the frame rate and moves between them. Spec: docs/specs/01-scene.md.
// No graphics here: time comes in as a parameter, so the logic is tested without a screen.

export type Tier = 'low' | 'mid' | 'high';
export type QualitySetting = 'auto' | Tier;

export interface TierSpec {
  /** Most drawing-buffer pixels per stage unit (device pixel ratio × how far the stage is scaled up). */
  pixel: number;
  /** Fur shells drawn over the cat's body. */
  fur: number;
  /** Shadow map size; 0 = no real shadows, only soft blobs under things. */
  shadow: 0 | 1024 | 2048;
  /** The cat's atlas: 2048 (its face is seen close up) or halved to 1024. */
  atlas: 'full' | 'half';
}
export const TIERS: Record<Tier, TierSpec> = {
  low: { pixel: 1.25, fur: 0, shadow: 0, atlas: 'half' },
  mid: { pixel: 1.75, fur: 3, shadow: 1024, atlas: 'full' },
  high: { pixel: 2.2, fur: 6, shadow: 2048, atlas: 'full' },
};
const ORDER: Tier[] = ['low', 'mid', 'high'];

const SLOW_FPS = 28, SLOW_FOR = 3000;     // this slow for this long (ms): one tier down
const FAST_FPS = 55, FAST_FOR = 10000;    // this fast for this long: try one tier up
/** After any change the scene recompiles and reallocates; those frames say nothing. */
const SETTLE = 2000;
/** Dropping back this soon after going up means the higher tier is too much for this device. */
const REGRET = 20000;

export class QualityGovernor {
  tier: Tier;
  /** Smoothed frames per second, for the debug read-out. */
  fps = 60;
  private setting: QualitySetting = 'auto';
  private slow = 0;
  private fast = 0;
  private settle = SETTLE;
  private sinceUp = Infinity;
  private ceiling: Tier = 'high';

  constructor(start: Tier = 'mid') { this.tier = start; }

  /** The player's choice. Returns true when the tier changed because of it. */
  set(setting: QualitySetting): boolean {
    if (setting === this.setting) return false;
    this.setting = setting;
    this.slow = this.fast = 0;
    this.settle = SETTLE;
    if (setting === 'auto' || setting === this.tier) return false;
    this.tier = setting;
    return true;
  }

  /** Feed one frame's duration in ms. Returns the new tier when it has just changed, else null. */
  frame(dt: number): Tier | null {
    if (!(dt > 0) || dt > 250) return null;      // the tab was away or the device hiccuped: not a measurement
    this.fps += (1000 / dt - this.fps) * 0.1;
    if (this.setting !== 'auto') return null;
    if (this.settle > 0) { this.settle -= dt; return null; }
    this.sinceUp += dt;
    if (this.fps < SLOW_FPS) { this.slow += dt; this.fast = 0; }
    else if (this.fps > FAST_FPS) { this.fast += dt; this.slow = 0; }
    else { this.slow = Math.max(0, this.slow - dt); this.fast = 0; }

    const at = ORDER.indexOf(this.tier);
    if (this.slow >= SLOW_FOR && at > 0) {
      // went up, and it did not hold: do not try that tier again this session
      if (this.sinceUp < REGRET) this.ceiling = ORDER[at - 1];
      return this.move(at - 1);
    }
    if (this.fast >= FAST_FOR && at < ORDER.indexOf(this.ceiling)) {
      this.sinceUp = 0;
      return this.move(at + 1);
    }
    return null;
  }

  private move(to: number): Tier {
    this.tier = ORDER[to];
    this.slow = this.fast = 0;
    this.settle = SETTLE;
    return this.tier;
  }
}
