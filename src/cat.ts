// Barsik: a procedural, layered SVG cat in a soft "clay" style.
// Volume comes from radial gradients, soft ambient-occlusion blobs and rim
// highlights (no SVG filters, so it stays cheap on phones).
// Poses are separate body groups; the head is shared and moved by CSS.
// The face is split into depth layers (ears / marks / face / pupils) that
// shift by different amounts when the cat looks around — a fake 3D head turn.
// If painted art exists for the current mood (see ASSETS.md), it replaces the SVG.

import type { Mood, Pose } from './game';
import type { Cat3DView } from './cat3dview';

const FUR = 'url(#c-fur)';
const HEAD = 'url(#c-fur-head)';
const WHITE = 'url(#c-white)';
const AO = 'url(#c-ao)';
const HI = 'url(#c-hi)';
const STRIPE = '#c25a22';
const LINE = '#33200f';

const BODY_SIT = 'M120 90 C 164 90 186 140 189 182 C 192 218 172 234 120 234 C 68 234 48 218 51 182 C 54 140 76 90 120 90 Z';
const BODY_CROUCH = 'M68 206 C 68 182 108 168 150 160 C 186 153 217 162 216 190 C 215 217 190 229 150 229 C 110 229 68 231 68 206 Z';
const HEAD_PATH = 'M58 88 C 54 50 85 30 120 30 C 155 30 186 50 182 88 C 180 118 155 134 120 134 C 85 134 60 118 58 88 Z';
const TAIL_SIT = 'M166 220 C 212 230 230 198 220 168 C 215 152 220 140 231 136';
const TAIL_CURL = 'M224 196 C 236 238 150 242 92 233';
const TAIL_CROUCH = 'M204 176 C 234 150 236 112 215 96';

const tail = (d: string, w: number, tipX: number, tipY: number) => `
  <path d="${d}" fill="none" stroke="${FUR}" stroke-width="${w}" stroke-linecap="round"/>
  <path d="${d}" fill="none" stroke="${STRIPE}" stroke-width="${w}" stroke-dasharray="5 13" opacity=".5"/>
  <path d="${d}" fill="none" stroke="#fff" stroke-width="${w * 0.28}" stroke-linecap="round" opacity=".16" transform="translate(-2 -3)"/>
  <circle cx="${tipX}" cy="${tipY}" r="${w / 2}" fill="${WHITE}"/>`;

const eye = (x: number) => `
  <g transform="translate(${x} 81)"><g class="eye">
    <ellipse rx="16.5" ry="18.5" fill="${LINE}"/>
    <g clip-path="url(#c-clip-eye)">
      <ellipse rx="15" ry="17" fill="url(#c-iris)"/>
      <ellipse rx="15" ry="17" fill="none" stroke="#4a6a1c" stroke-width="2.4" opacity=".55"/>
      <g class="look"><ellipse class="pupil" rx="8" ry="12.5" fill="#150b07"/></g>
      <path d="M-17 -20 H17 V-6 Q0 -13 -17 -6 Z" fill="#1c0d05" opacity=".3"/>
      <g class="look hl"><circle cx="-5.2" cy="-7.2" r="4.6" fill="#fff"/><circle cx="4.8" cy="6.5" r="2.1" fill="#fff" opacity=".9"/></g>
    </g>
  </g></g>`;

const CAT_SVG = /* svg */ `
<svg class="cat-svg" viewBox="0 0 240 240" aria-hidden="true">
  <defs>
    <radialGradient id="c-fur" cx=".4" cy=".28" r=".9">
      <stop offset="0" stop-color="#ffc988"/><stop offset=".5" stop-color="#f6963f"/><stop offset="1" stop-color="#d36a25"/>
    </radialGradient>
    <radialGradient id="c-fur-head" gradientUnits="userSpaceOnUse" cx="102" cy="54" r="106">
      <stop offset="0" stop-color="#ffcd8e"/><stop offset=".52" stop-color="#f79a42"/><stop offset="1" stop-color="#d66d27"/>
    </radialGradient>
    <radialGradient id="c-white" cx=".5" cy=".28" r=".85">
      <stop offset="0" stop-color="#ffffff"/><stop offset=".6" stop-color="#fbf1e4"/><stop offset="1" stop-color="#e9d4bd"/>
    </radialGradient>
    <linearGradient id="c-ear" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#ffc4c8"/><stop offset="1" stop-color="#ee8792"/>
    </linearGradient>
    <radialGradient id="c-iris" cx=".5" cy=".74" r=".8">
      <stop offset="0" stop-color="#f4f78e"/><stop offset=".5" stop-color="#b9d84c"/><stop offset="1" stop-color="#6c992a"/>
    </radialGradient>
    <radialGradient id="c-ao"><stop offset="0" stop-color="#6b2f10" stop-opacity=".46"/><stop offset="1" stop-color="#6b2f10" stop-opacity="0"/></radialGradient>
    <radialGradient id="c-hi"><stop offset="0" stop-color="#fff" stop-opacity=".6"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>
    <radialGradient id="c-ground"><stop offset="0" stop-color="#3a1808" stop-opacity=".45"/><stop offset="1" stop-color="#3a1808" stop-opacity="0"/></radialGradient>
    <clipPath id="c-clip-sit"><path d="${BODY_SIT}"/></clipPath>
    <clipPath id="c-clip-crouch"><path d="${BODY_CROUCH}"/></clipPath>
    <clipPath id="c-clip-head"><path d="${HEAD_PATH}"/></clipPath>
    <clipPath id="c-clip-eye"><ellipse rx="15" ry="17"/></clipPath>
  </defs>

  <ellipse class="ground" cx="120" cy="232" rx="96" ry="12" fill="url(#c-ground)"/>

  <g class="cat-inner">
    <!-- ===== SIT ===== -->
    <g class="pose pose-sit">
      <g class="tail tail-sit">${tail(TAIL_SIT, 21, 231, 136)}</g>
      <g class="body body-sit">
        <ellipse cx="66" cy="210" rx="28" ry="22" fill="${FUR}"/>
        <ellipse cx="174" cy="210" rx="28" ry="22" fill="${FUR}"/>
        <path d="${BODY_SIT}" fill="${FUR}"/>
        <path d="M63 166 Q 78 163 87 173 M56 189 Q 73 186 84 196 M177 166 Q 162 163 153 173 M184 189 Q 167 186 156 196" stroke="${STRIPE}" stroke-width="4.8" stroke-linecap="round" fill="none" opacity=".68"/>
        <ellipse cx="80" cy="150" rx="20" ry="48" fill="${HI}" opacity=".5" clip-path="url(#c-clip-sit)"/>
        <path d="M120 106 C 148 108 155 150 150 188 C 147 213 135 228 120 228 C 105 228 93 213 90 188 C 85 150 92 108 120 106 Z" fill="${WHITE}"/>
        <ellipse cx="120" cy="122" rx="64" ry="32" fill="${AO}" clip-path="url(#c-clip-sit)"/>
        <ellipse cx="120" cy="218" rx="36" ry="7" fill="${AO}" opacity=".5"/>
        <ellipse cx="101" cy="226" rx="17" ry="10.5" fill="${WHITE}"/>
        <ellipse cx="139" cy="226" rx="17" ry="10.5" fill="${WHITE}"/>
        <path d="M96 222 v6.5 M104 222 v6.5 M134 222 v6.5 M142 222 v6.5" stroke="#d9c3ab" stroke-width="1.7" stroke-linecap="round"/>
      </g>
    </g>

    <!-- ===== CURL (sleep) ===== -->
    <g class="pose pose-curl">
      <g class="body body-curl">
        <ellipse cx="134" cy="198" rx="94" ry="40" fill="${FUR}"/>
        <ellipse cx="146" cy="170" rx="62" ry="12" fill="${HI}" opacity=".5"/>
        <path d="M110 165 Q 116 176 112 189 M134 161 Q 140 174 136 189 M158 163 Q 164 176 160 191 M182 169 Q 188 182 184 195" stroke="${STRIPE}" stroke-width="5" stroke-linecap="round" fill="none" opacity=".62"/>
        <ellipse cx="86" cy="196" rx="48" ry="32" fill="${AO}"/>
        ${tail(TAIL_CURL, 21, 92, 233)}
        <ellipse cx="116" cy="227" rx="15" ry="8.5" fill="${WHITE}"/>
      </g>
    </g>

    <!-- ===== CROUCH (play) ===== -->
    <g class="pose pose-crouch">
      <g class="tail tail-crouch">${tail(TAIL_CROUCH, 19, 215, 96)}</g>
      <g class="body body-crouch">
        <ellipse cx="192" cy="208" rx="30" ry="23" fill="${FUR}"/>
        <path d="${BODY_CROUCH}" fill="${FUR}"/>
        <ellipse cx="166" cy="170" rx="42" ry="9" fill="${HI}" opacity=".5" transform="rotate(-10 166 170)"/>
        <path d="M140 164 Q 146 176 142 187 M164 160 Q 170 172 166 185 M188 162 Q 194 174 190 187" stroke="${STRIPE}" stroke-width="5" stroke-linecap="round" fill="none" opacity=".62"/>
        <ellipse cx="96" cy="200" rx="42" ry="28" fill="${AO}" clip-path="url(#c-clip-crouch)"/>
        <ellipse cx="50" cy="229" rx="18" ry="9" fill="${WHITE}"/>
        <ellipse cx="83" cy="231" rx="18" ry="9" fill="${WHITE}"/>
        <path d="M44 226 v5.5 M52 226 v5.5 M78 228 v5.5 M86 228 v5.5" stroke="#d9c3ab" stroke-width="1.6" stroke-linecap="round"/>
      </g>
    </g>

    <!-- ===== HEAD (shared) ===== -->
    <g class="head">
      <g class="ears">
        <g class="ear ear-l">
          <path d="M63 70 C 57 42 59 20 69 7 C 81 12 100 30 112 44 Z" fill="${FUR}"/>
          <path d="M71 58 C 68 42 70 28 74 20 C 83 27 94 38 100 46 Z" fill="url(#c-ear)"/>
          <path d="M77 53 L80 37 M83 51 L88 41" stroke="#fff5ee" stroke-width="2.2" stroke-linecap="round" opacity=".75"/>
        </g>
        <g class="ear ear-r">
          <path d="M177 70 C 183 42 181 20 171 7 C 159 12 140 30 128 44 Z" fill="${FUR}"/>
          <path d="M169 58 C 172 42 170 28 166 20 C 157 27 146 38 140 46 Z" fill="url(#c-ear)"/>
          <path d="M163 53 L160 37 M157 51 L152 41" stroke="#fff5ee" stroke-width="2.2" stroke-linecap="round" opacity=".75"/>
        </g>
      </g>
      <path d="M66 84 L44 90 L60 98 L42 107 L61 111 L50 122 L74 120 Z M174 84 L196 90 L180 98 L198 107 L179 111 L190 122 L166 120 Z" fill="${HEAD}" stroke="${HEAD}" stroke-width="3" stroke-linejoin="round"/>
      <path d="${HEAD_PATH}" fill="${HEAD}"/>
      <ellipse cx="100" cy="52" rx="40" ry="17" fill="${HI}" opacity=".55" transform="rotate(-12 100 52)"/>
      <ellipse cx="120" cy="138" rx="56" ry="17" fill="${AO}" clip-path="url(#c-clip-head)"/>

      <g class="marks">
        <path d="M120 35 L120 52 M106 37 L109.5 52 M134 37 L130.5 52" stroke="${STRIPE}" stroke-width="5.5" stroke-linecap="round"/>
        <path d="M59 78 Q 68 77 72 83 M61 92 Q 69 90 73 95 M181 78 Q 172 77 168 83 M179 92 Q 171 90 167 95" stroke="${STRIPE}" stroke-width="4" stroke-linecap="round" fill="none" opacity=".6"/>
      </g>

      <g class="face">
        <ellipse class="blush" cx="78" cy="106" rx="10.5" ry="6"/>
        <ellipse class="blush" cx="162" cy="106" rx="10.5" ry="6"/>

        <g class="eyes-open">${eye(95)}${eye(145)}</g>
        <g class="lids lids-angry">
          <path d="M76 58 L114 58 L114 79 L76 67 Z M126 58 L164 58 L164 67 L126 79 Z" fill="${HEAD}"/>
          <path d="M77 67.5 L113 79.5 M127 79.5 L163 67.5" stroke="${LINE}" stroke-width="3.6" stroke-linecap="round"/>
        </g>
        <g class="lids lids-sleepy">
          <path d="M76 58 H114 V81 H76 Z M126 58 H164 V81 H126 Z" fill="${HEAD}"/>
          <path d="M80 81 Q 95 84.5 110 81 M130 81 Q 145 84.5 160 81" stroke="${LINE}" stroke-width="3.2" stroke-linecap="round" fill="none"/>
        </g>
        <path class="eyes-happy" d="M81 86 Q 95 67 109 86 M131 86 Q 145 67 159 86" stroke="${LINE}" stroke-width="4.4" stroke-linecap="round" fill="none"/>
        <path class="eyes-closed" d="M81 80 Q 95 91 109 80 M131 80 Q 145 91 159 80" stroke="${LINE}" stroke-width="3.8" stroke-linecap="round" fill="none"/>

        <ellipse cx="107" cy="107" rx="17.5" ry="13.5" fill="${WHITE}"/>
        <ellipse cx="133" cy="107" rx="17.5" ry="13.5" fill="${WHITE}"/>
        <ellipse cx="120" cy="119" rx="12.5" ry="8.5" fill="${WHITE}"/>
        <g fill="#c7a68a"><circle cx="100" cy="105" r="1.1"/><circle cx="104" cy="110.5" r="1.1"/><circle cx="98" cy="111.5" r="1.1"/><circle cx="140" cy="105" r="1.1"/><circle cx="136" cy="110.5" r="1.1"/><circle cx="142" cy="111.5" r="1.1"/></g>
        <path d="M112.5 95.5 Q 120 92 127.5 95.5 Q 125.5 102.5 120 103.5 Q 114.5 102.5 112.5 95.5 Z" fill="#ef8797"/>
        <ellipse cx="117.5" cy="96.6" rx="2.6" ry="1.2" fill="#fff" opacity=".6"/>
        <path class="mouth m-smile" d="M120 103.5 V106.5 M109.5 106 Q 115 112.5 120 106.5 Q 125 112.5 130.5 106" stroke="#5b3226" stroke-width="2.4" stroke-linecap="round" fill="none"/>
        <g class="mouth m-open">
          <path d="M110.5 106.5 Q 120 102.5 129.5 106.5 Q 129 124 120 124.5 Q 111 124 110.5 106.5 Z" fill="#7d2b38"/>
          <ellipse cx="120" cy="119.5" rx="5.8" ry="4" fill="#f08c9a"/>
          <path d="M113.6 106 l1.9 4.4 l1.9 -4.8 z M122.6 105.6 l1.9 4.8 l1.9 -4.4 z" fill="#fff"/>
        </g>
        <path class="mouth m-flat" d="M120 103.5 V107 M111 111.5 Q 120 106 129 111.5" stroke="#5b3226" stroke-width="2.4" stroke-linecap="round" fill="none"/>
        <path class="whisk whisk-l" d="M92 106 Q 72 100 50 99 M92 111 Q 70 111 48 113 M93 116 Q 74 120 54 126" stroke="#fff" stroke-width="1.5" stroke-linecap="round" fill="none" opacity=".9"/>
        <path class="whisk whisk-r" d="M148 106 Q 168 100 190 99 M148 111 Q 170 111 192 113 M147 116 Q 166 120 186 126" stroke="#fff" stroke-width="1.5" stroke-linecap="round" fill="none" opacity=".9"/>
        <g class="snot"><circle cx="131" cy="97" r="8" fill="#cfe9ff" fill-opacity=".45" stroke="#fff" stroke-opacity=".8" stroke-width="1.2"/><circle cx="128" cy="94" r="2" fill="#fff" opacity=".8"/></g>
      </g>

      <path class="vein" transform="translate(178 34)" d="M-9 -3 Q -3 -3 -3 -9 M3 -9 Q 3 -3 9 -3 M9 3 Q 3 3 3 9 M-3 9 Q -3 3 -9 3" stroke="#e5484d" stroke-width="3.6" stroke-linecap="round" fill="none"/>
    </g>
  </g>
</svg>`;

export class CatView {
  el: HTMLDivElement;
  private svg: SVGSVGElement;
  private head: SVGGElement;
  private clipHolder: HTMLDivElement;
  private clipUrl: string | null = null;
  private pos = '';
  private lastX = 0;
  /** Real 3D model, when it has loaded (see cat3dview.ts). Takes over from the SVG / pictures. */
  view3d: Cat3DView | null = null;
  get is3D() { return !!this.view3d?.ready; }

  /** Try to switch to the 3D cat. Resolves false (and nothing changes) if it can't load. */
  async enable3D(): Promise<boolean> {
    const { Cat3DView } = await import('./cat3dview');
    const view = new Cat3DView(this.el);
    if (!(await view.load())) return false;
    this.view3d = view;
    this.el.classList.add('has-3d');
    return true;
  }
  update3D(dt: number, stageScale: number, catScale: number) {
    this.view3d?.update(dt, stageScale, catScale, this.el.dataset.twitchy === 'true');
  }

  constructor(parent: HTMLElement) {
    this.el = document.createElement('div');
    this.el.className = 'cat';
    this.el.innerHTML = CAT_SVG + '<div class="cat-clip"></div>' +
      // emotes for painted art, where the face itself can't change
      '<div class="emote emote-angry"><svg viewBox="-14 -14 28 28"><path d="M-9 -3 Q -3 -3 -3 -9 M3 -9 Q 3 -3 9 -3 M9 3 Q 3 3 3 9 M-3 9 Q -3 3 -9 3" stroke="#e5484d" stroke-width="3.6" stroke-linecap="round" fill="none"/></svg></div>';
    parent.appendChild(this.el);
    this.svg = this.el.querySelector('svg')!;
    this.head = this.el.querySelector('.head')!;
    this.clipHolder = this.el.querySelector('.cat-clip')!;
    this.scheduleEarFlick();
  }

  set(mood: Mood, pose: Pose, twitchy: boolean) {
    const d = this.el.dataset;
    if (d.face !== mood) d.face = mood;
    if (d.pose !== pose) d.pose = pose;
    const t = String(twitchy);
    if (d.twitchy !== t) d.twitchy = t;
    this.view3d?.setMood(mood);
  }

  /** Position in stage units (x = centre, y = paws baseline). Hops when the spot changes. */
  place(x: number, y: number, scale = 1) {
    const key = `${x},${y},${scale}`;
    if (key === this.pos) return false;
    const first = !this.pos;
    this.pos = key;
    this.el.style.setProperty('--x', String(x));
    this.el.style.setProperty('--y', String(y));
    this.el.style.setProperty('--s', String(scale));
    if (!first) {
      if (!this.is3D) this.pulse('hopping', 950);   // (the 3D cat walks by itself, see cat3dview.ts)
    }
    this.lastX = x;
    return !first;
  }

  /** Eyes (and the whole face, a little) follow a point given in client coordinates. */
  lookAt(cx: number, cy: number) {
    if (this.is3D) {
      const h = this.view3d!.headClient();
      const lim = (v: number) => Math.max(-1, Math.min(1, v));
      this.view3d!.look(lim((cx - h.x) / 170), lim((cy - h.y) / 200));
      return;
    }
    const r = this.head.getBoundingClientRect();
    const hx = r.left + r.width / 2, hy = r.top + r.height * 0.5;
    const k = (v: number) => Math.max(-1, Math.min(1, v));
    this.svg.style.setProperty('--lx', (k((cx - hx) / 150) * 4.2).toFixed(2));
    this.svg.style.setProperty('--ly', (k((cy - hy) / 170) * 4.2).toFixed(2));
  }
  look(nx: number, ny: number) {
    if (this.is3D) { this.view3d!.look(nx * 0.8, ny * 0.6); return; }
    this.svg.style.setProperty('--lx', (nx * 4.2).toFixed(2));
    this.svg.style.setProperty('--ly', (ny * 4.2).toFixed(2));
  }

  headRect(): DOMRect {
    if (this.is3D) {
      // callers anchor at (centre x, top + 35% of height): give them a box around the head
      const h = this.view3d!.headClient();
      return new DOMRect(h.x - h.r, h.y - h.r * 0.7, h.r * 2, h.r * 2);
    }
    return this.clipUrl ? this.el.getBoundingClientRect() : this.head.getBoundingClientRect();
  }
  eyeRects() { return [...this.el.querySelectorAll<SVGGElement>('.eye')].map((e) => e.getBoundingClientRect()); }

  /** Play a one-shot CSS state (boop, meowing, slowblink, hopping…). */
  pulse(cls: string, ms: number) {
    this.el.classList.remove(cls);
    void this.el.offsetWidth;
    this.el.classList.add(cls);
    setTimeout(() => this.el.classList.remove(cls), ms);
  }
  /** The mouth for a meow (the sound itself is sound.ts's: call both). */
  meow(kind: 'short' | 'beg' | 'grumpy' | 'happy' = 'short') { if (this.is3D) this.view3d!.say(kind); else this.pulse('meowing', 650); }
  /** Hiss, yawn, lick the lips, leave the tongue out: only the 3D cat's face can. */
  hiss() { this.view3d?.say('hiss'); }
  yawn() { this.view3d?.say('yawn'); }
  lick() { this.view3d?.say('lick'); }
  blep() { this.view3d?.say('blep'); }
  /** Tip the head over, curious (3D). */
  tilt() { this.view3d?.tilt(); }
  /** A stroke that pleased it: the 3D cat leans into the hand, and kneads if it goes on. */
  stroke() { this.view3d?.stroke(); }
  boop() { if (this.is3D) this.view3d!.boop(); else this.pulse('boop', 460); }
  slowBlink() { if (this.is3D) this.view3d!.slowBlink(); else this.pulse('slowblink', 1300); }

  pounce(dir: number) {
    if (this.is3D) { this.view3d!.pounce(dir); return; }
    this.el.style.setProperty('--pdir', String(dir));
    this.pulse('pouncing', 560);
  }

  private scheduleEarFlick() {
    setTimeout(() => {
      this.pulse(Math.random() < 0.5 ? 'flick-l' : 'flick-r', 380);
      this.scheduleEarFlick();
    }, 3500 + Math.random() * 6000);
  }

  /** Swap in painted art (video/webp/png) for the current mood, or back to SVG. */
  setClip(url: string | null) {
    if (url === this.clipUrl) return;
    this.clipUrl = url;
    this.clipHolder.innerHTML = '';
    this.el.classList.toggle('has-clip', !!url);
    if (!url) return;
    const isVideo = /\.(webm|mp4|mov)$/i.test(url);
    const m = isVideo ? document.createElement('video') : document.createElement('img');
    m.src = url;
    if (m instanceof HTMLVideoElement) { m.autoplay = m.loop = m.muted = m.playsInline = true; }
    this.clipHolder.appendChild(m);
  }
}
