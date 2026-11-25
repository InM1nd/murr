// Tiny synthesized sound set (WebAudio, no audio files).
// Everything is quiet and soft on purpose; the toggle lives in settings.

import { platform } from './platform';

const KEY = 'barsik.sound';

class Sfx {
  enabled = platform.kv.get(KEY) !== 'off';
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private noiseBuf!: AudioBuffer;
  private purr: { gain: GainNode; stop: () => void } | null = null;
  private rainNode: { gain: GainNode; stop: () => void } | null = null;
  private wantRain = false;

  /** Call from a user gesture — browsers only start audio after one. */
  unlock() {
    if (this.ctx) { if (this.ctx.state === 'suspended') void this.ctx.resume(); return; }
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = this.enabled ? 0.9 : 0;
    this.master.connect(this.ctx.destination);
    const len = this.ctx.sampleRate;
    this.noiseBuf = this.ctx.createBuffer(1, len, len);
    const d = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    if (this.wantRain) this.rain(true);
  }

  setEnabled(on: boolean) {
    this.enabled = on;
    try { platform.kv.set(KEY, on ? 'on' : 'off'); } catch { /* storage blocked: the choice lasts for this visit */ }
    if (this.ctx) this.master.gain.setTargetAtTime(on ? 0.9 : 0, this.ctx.currentTime, 0.05);
  }

  private get t() { return this.ctx!.currentTime; }
  private ready() { return !!this.ctx && this.enabled && this.ctx.state === 'running'; }

  private tone(type: OscillatorType, freqs: Array<[number, number]>, dur: number, vol: number, delay = 0, dest?: AudioNode) {
    const c = this.ctx!, t0 = this.t + delay;
    const o = c.createOscillator(), g = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freqs[0][1], t0);
    for (const [at, f] of freqs.slice(1)) o.frequency.exponentialRampToValueAtTime(f, t0 + at * dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(vol, t0 + Math.min(0.02, dur * 0.2));
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g).connect(dest ?? this.master);
    o.start(t0); o.stop(t0 + dur + 0.02);
    return o;
  }

  private noise(dur: number, vol: number, filter: { type: BiquadFilterType; f: number; f2?: number; q?: number }, delay = 0) {
    const c = this.ctx!, t0 = this.t + delay;
    const s = c.createBufferSource(), bq = c.createBiquadFilter(), g = c.createGain();
    s.buffer = this.noiseBuf; s.loop = true;
    bq.type = filter.type; bq.Q.value = filter.q ?? 1;
    bq.frequency.setValueAtTime(filter.f, t0);
    if (filter.f2) bq.frequency.exponentialRampToValueAtTime(filter.f2, t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(vol, t0 + Math.min(0.015, dur * 0.3));
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    s.connect(bq).connect(g).connect(this.master);
    s.start(t0, Math.random() * 0.5); s.stop(t0 + dur + 0.02);
  }

  // ---------- one-shots ----------
  tap() { if (this.ready()) this.tone('sine', [[0, 540], [1, 380]], 0.07, 0.07); }
  deny() { if (this.ready()) { this.tone('sine', [[0, 260], [1, 200]], 0.09, 0.07); this.tone('sine', [[0, 220], [1, 170]], 0.11, 0.07, 0.1); } }
  pop() { if (this.ready()) this.tone('sine', [[0, 620 + Math.random() * 200], [1, 1150]], 0.09, 0.06); }
  click() { if (this.ready()) { this.noise(0.03, 0.12, { type: 'highpass', f: 2500 }); this.tone('square', [[0, 1500], [1, 900]], 0.03, 0.03); } }
  boing() { if (this.ready()) this.tone('sine', [[0, 300], [0.4, 640], [1, 260]], 0.2, 0.08); }
  whoosh() { if (this.ready()) this.noise(0.16, 0.05, { type: 'bandpass', f: 500, f2: 2200, q: 1.5 }); }
  hiss() { if (this.ready()) { this.noise(0.4, 0.14, { type: 'highpass', f: 2800 }); this.tone('sawtooth', [[0, 320], [1, 220]], 0.3, 0.035); } }
  crunch() { if (this.ready()) for (let i = 0; i < 6; i++) this.noise(0.05, 0.1, { type: 'bandpass', f: 1800 + Math.random() * 1400, q: 2 }, 0.9 + i * 0.36 + Math.random() * 0.05); }
  pour() { if (this.ready()) for (let i = 0; i < 9; i++) this.noise(0.03, 0.07, { type: 'bandpass', f: 2600 + Math.random() * 1500, q: 3 }, i * 0.045); }
  sweep() { if (this.ready()) for (let i = 0; i < 3; i++) this.noise(0.2, 0.07, { type: 'bandpass', f: i % 2 ? 2600 : 900, f2: i % 2 ? 900 : 2600, q: 1.2 }, i * 0.26); }
  sparkle() { if (this.ready()) [1568, 1976, 2349].forEach((f, i) => this.tone('sine', [[0, f]], 0.22, 0.035, i * 0.07)); }
  chime() { if (this.ready()) [784, 988, 1175, 1568].forEach((f, i) => { this.tone('triangle', [[0, f]], 0.5, 0.07, i * 0.1); this.tone('sine', [[0, f * 2]], 0.4, 0.02, i * 0.1); }); }
  lullaby() { if (this.ready()) [659, 523, 392].forEach((f, i) => this.tone('sine', [[0, f]], 0.5, 0.05, i * 0.22)); }

  /** Vowel-ish meow: a gliding tone pushed through two formant filters. */
  meow(kind: 'short' | 'beg' | 'grumpy' | 'happy' = 'short') {
    if (!this.ready()) return;
    const c = this.ctx!, t0 = this.t;
    const p = {
      short: { dur: 0.34, f: [560, 820, 520], vol: 0.11 },
      beg: { dur: 0.62, f: [520, 930, 480], vol: 0.12 },
      grumpy: { dur: 0.5, f: [330, 300, 210], vol: 0.11 },
      happy: { dur: 0.26, f: [700, 1020, 860], vol: 0.09 },
    }[kind];
    const k = 0.94 + Math.random() * 0.12;
    const o = c.createOscillator(), o2 = c.createOscillator();
    o.type = 'sawtooth'; o2.type = 'triangle';
    for (const osc of [o, o2]) {
      osc.frequency.setValueAtTime(p.f[0] * k, t0);
      osc.frequency.linearRampToValueAtTime(p.f[1] * k, t0 + p.dur * 0.35);
      osc.frequency.linearRampToValueAtTime(p.f[2] * k, t0 + p.dur);
    }
    const vib = c.createOscillator(), vg = c.createGain();
    vib.frequency.value = kind === 'grumpy' ? 28 : 7; vg.gain.value = kind === 'grumpy' ? 26 : 9;
    vib.connect(vg); vg.connect(o.frequency); vg.connect(o2.frequency);
    const f1 = c.createBiquadFilter(), f2 = c.createBiquadFilter(), mix = c.createGain(), g = c.createGain();
    f1.type = 'bandpass'; f1.Q.value = 3.5; f1.frequency.setValueAtTime(900, t0); f1.frequency.linearRampToValueAtTime(1500, t0 + p.dur * 0.4); f1.frequency.linearRampToValueAtTime(800, t0 + p.dur);
    f2.type = 'bandpass'; f2.Q.value = 5; f2.frequency.value = 2700;
    o.connect(f1); o.connect(f2); o2.connect(f1);
    f1.connect(mix); f2.connect(mix); mix.gain.value = 1;
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(p.vol, t0 + 0.05);
    g.gain.setValueAtTime(p.vol, t0 + p.dur * 0.55);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + p.dur);
    mix.connect(g).connect(this.master);
    for (const n of [o, o2, vib]) { n.start(t0); n.stop(t0 + p.dur + 0.05); }
  }

  // ---------- loops ----------
  private loop(vol: number, build: (c: AudioContext, out: GainNode) => AudioScheduledSourceNode[]) {
    const c = this.ctx!;
    const gain = c.createGain();
    gain.gain.value = 0.0001;
    gain.gain.setTargetAtTime(vol, c.currentTime, 0.25);
    gain.connect(this.master);
    const nodes = build(c, gain);
    nodes.forEach((n) => n.start());
    return {
      gain,
      stop: () => {
        gain.gain.setTargetAtTime(0.0001, c.currentTime, 0.18);
        setTimeout(() => { nodes.forEach((n) => { try { n.stop(); } catch { /* already stopped */ } }); gain.disconnect(); }, 900);
      },
    };
  }

  setPurr(on: boolean) {
    if (on === !!this.purr) return;
    if (!on) { this.purr!.stop(); this.purr = null; return; }
    if (!this.ready()) return;
    this.purr = this.loop(0.5, (c, out) => {
      const s = c.createBufferSource(); s.buffer = this.noiseBuf; s.loop = true;
      const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 210; lp.Q.value = 1.2;
      const am = c.createGain(); am.gain.value = 0.5;
      const lfo = c.createOscillator(); lfo.type = 'sawtooth'; lfo.frequency.value = 23;
      const lg = c.createGain(); lg.gain.value = 0.5;
      lfo.connect(lg).connect(am.gain);
      // slow "breathing" swell on top of the rumble
      const br = c.createOscillator(); br.frequency.value = 0.55;
      const bg = c.createGain(); bg.gain.value = 0.18;
      br.connect(bg).connect(out.gain);
      const hum = c.createOscillator(); hum.type = 'triangle'; hum.frequency.value = 46;
      const hg = c.createGain(); hg.gain.value = 0.12;
      s.connect(lp).connect(am).connect(out);
      hum.connect(hg).connect(am);
      return [s, lfo, br, hum];
    });
  }

  rain(on: boolean) {
    this.wantRain = on;
    if (on === !!this.rainNode) return;
    if (!on) { this.rainNode!.stop(); this.rainNode = null; return; }
    if (!this.ready()) return;
    this.rainNode = this.loop(0.05, (c, out) => {
      const s = c.createBufferSource(); s.buffer = this.noiseBuf; s.loop = true;
      const hp = c.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 500;
      const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 5200;
      s.connect(hp).connect(lp).connect(out);
      return [s];
    });
  }
}

export const sfx = new Sfx();
