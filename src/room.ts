// The "Soft Clay" room. Stage is a fixed 400x620 logical space scaled to
// cover the screen (anchored to the bottom); all positions are in stage units.
//
// Layers (back → front):
//   back  — room background, litter box, bed (back half)
//   cat
//   front — bowl, bed front rim, gift, feather toy
//   light — vignette + time-of-day / lights-off grading (blend modes)
//   fx    — particles, bubbles, eye glows

export const STAGE_W = 400;
export const STAGE_H = 620;

/** Key spots the cat walks to. y = paws baseline. */
export const SPOTS = {
  home: { x: 200, y: 580, s: 1 },
  bowl: { x: 140, y: 574, s: 0.95 },
  bed: { x: 302, y: 571, s: 0.6 },
  play: { x: 208, y: 584, s: 1 },
};
export const LITTER = { x: 70, y: 450 };
export const BOWL = { x: 82, y: 572 };
export const GIFT = { x: 148, y: 600 };

const VP = { x: 200, y: 150 };
const FLOOR_Y = 412;

let seed = 11;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

function floorLines(): string {
  let d = '';
  for (let xb = -600; xb <= 1000; xb += 74) {
    const t = (FLOOR_Y - VP.y) / (STAGE_H - VP.y);
    d += `M${(VP.x + (xb - VP.x) * t).toFixed(1)} ${FLOOR_Y} L${xb} ${STAGE_H} `;
  }
  let y = FLOOR_Y, step = 13;
  while (y < STAGE_H) { y += step; step *= 1.32; d += `M0 ${y.toFixed(1)} H${STAGE_W} `; }
  return d;
}

function vines(): string {
  let out = '';
  const strands = [
    { x: 40, len: 270, amp: 9 }, { x: 58, len: 205, amp: 7 }, { x: 26, len: 170, amp: 6 }, { x: 70, len: 130, amp: 5 },
  ];
  for (const v of strands) {
    let path = `M${v.x} 70`;
    const leaves: string[] = [];
    for (let i = 1; i <= 13; i++) {
      const t = i / 13;
      const x = v.x + Math.sin(t * 5 + v.x) * v.amp;
      const y = 70 + t * v.len;
      path += ` L${x.toFixed(1)} ${y.toFixed(1)}`;
      const side = i % 2 ? 1 : -1;
      const sz = 8 + rnd() * 4.5 - t * 2.5;
      const rot = side * (35 + rnd() * 25);
      const g = rnd() < 0.5 ? 'url(#leafA)' : 'url(#leafB)';
      leaves.push(`<path transform="translate(${(x + side * 5.5).toFixed(1)} ${y.toFixed(1)}) rotate(${rot.toFixed(0)}) scale(${(sz / 10).toFixed(2)})" d="M0 0 C -7 -4 -9 -12 -4 -16 C -1 -18 0 -16 0 -14 C 0 -16 1 -18 4 -16 C 9 -12 7 -4 0 0 Z" fill="${g}"/>`);
    }
    out += `<path d="${path}" stroke="#4f6b34" stroke-width="1.7" fill="none"/>` + leaves.join('');
  }
  return out;
}

function garland(): string {
  const swags = [
    { a: [-6, 82], c: [70, 134], b: [150, 86] },
    { a: [150, 86], c: [258, 118], b: [406, 72] },
  ];
  const colors = ['#ffe6a0', '#ffc9ae', '#fff3d0', '#ffd27a', '#ffdcc0'];
  let wire = '', bulbs = '', n = 0;
  for (const s of swags) {
    wire += `M${s.a[0]} ${s.a[1]} Q ${s.c[0]} ${s.c[1]} ${s.b[0]} ${s.b[1]} `;
    for (const t of [0.1, 0.27, 0.44, 0.61, 0.78, 0.93]) {
      const x = (1 - t) ** 2 * s.a[0] + 2 * (1 - t) * t * s.c[0] + t * t * s.b[0];
      const y = (1 - t) ** 2 * s.a[1] + 2 * (1 - t) * t * s.c[1] + t * t * s.b[1];
      const col = colors[n % colors.length];
      bulbs += `<g transform="translate(${x.toFixed(1)} ${(y + 5).toFixed(1)})"><g class="bulb" style="--i:${n}">
        <circle class="bulb-glow" r="13" fill="url(#bulbGlow)"/>
        <path d="M0 -6 V-2" stroke="#6a4636" stroke-width="1.6"/>
        <ellipse rx="3.3" ry="4.3" fill="${col}"/><ellipse cx="-1" cy="-1.4" rx="1" ry="1.5" fill="#fff" opacity=".8"/></g></g>`;
      n++;
    }
  }
  return `<g class="garland"><path d="${wire}" stroke="#6a4636" stroke-width="1.3" fill="none"/>${bulbs}</g>`;
}

function stars(): string {
  const pts = [[232, 138, 1.2], [262, 122, 0.9], [300, 132, 1.1], [246, 172, 0.9], [284, 160, 1.3], [312, 190, 1], [228, 204, 1.1], [296, 208, 0.8], [258, 196, 1]];
  return pts.map(([x, y, r], i) => `<circle cx="${x}" cy="${y}" r="${r}" style="--i:${i}"/>`).join('');
}

function rain(): string {
  let out = '';
  for (let i = 0; i < 22; i++) {
    const x = 214 + rnd() * 116, y = 104 + rnd() * 200, len = 9 + rnd() * 8;
    out += `<path d="M${x.toFixed(0)} ${y.toFixed(0)} l-3 ${len.toFixed(0)}" style="--i:${i}"/>`;
  }
  return out;
}

function motes(): string {
  let out = '';
  for (let i = 0; i < 11; i++) {
    out += `<circle cx="${(150 + rnd() * 180).toFixed(0)}" cy="${(300 + rnd() * 220).toFixed(0)}" r="${(0.8 + rnd() * 0.9).toFixed(1)}" style="--i:${i}"/>`;
  }
  return out;
}

const PAW = (x: number, y: number, s: number, fill: string) =>
  `<g fill="${fill}" transform="translate(${x} ${y}) scale(${s})"><ellipse cx="0" cy="2" rx="6" ry="5"/><circle cx="-6" cy="-5" r="2.4"/><circle cx="-2" cy="-8" r="2.4"/><circle cx="3" cy="-8" r="2.4"/><circle cx="7" cy="-5" r="2.4"/></g>`;

const ROOM_SVG = /* svg */ `
<svg class="room-svg" viewBox="0 0 ${STAGE_W} ${STAGE_H}" preserveAspectRatio="none" aria-hidden="true">
  <defs>
    <linearGradient id="wall" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#f3cba3"/><stop offset=".45" stop-color="#f6d2ab"/><stop offset="1" stop-color="#e6ac7f"/>
    </linearGradient>
    <pattern id="wallDots" width="26" height="26" patternUnits="userSpaceOnUse" patternTransform="rotate(18)">
      <circle cx="6" cy="6" r="1.5" fill="#b8683a" opacity=".5"/><circle cx="19" cy="19" r="1" fill="#fff" opacity=".7"/>
    </pattern>
    <radialGradient id="wallVig" cx=".55" cy=".5" r=".8">
      <stop offset=".45" stop-color="#6b3418" stop-opacity="0"/><stop offset="1" stop-color="#6b3418" stop-opacity=".34"/>
    </radialGradient>
    <linearGradient id="floor" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#b55f3b"/><stop offset=".5" stop-color="#cc7a50"/><stop offset="1" stop-color="#dc8f62"/>
    </linearGradient>
    <linearGradient id="floorShade" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#4a1f0c" stop-opacity=".34"/><stop offset="1" stop-color="#4a1f0c" stop-opacity="0"/>
    </linearGradient>
    <radialGradient id="ao"><stop offset="0" stop-color="#3a1808" stop-opacity=".5"/><stop offset="1" stop-color="#3a1808" stop-opacity="0"/></radialGradient>
    <linearGradient id="wood" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#96654a"/><stop offset="1" stop-color="#6c432f"/></linearGradient>
    <linearGradient id="cream" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff3de"/><stop offset="1" stop-color="#ecc9a0"/></linearGradient>
    <linearGradient id="skyDay" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#7cc0f2"/><stop offset="1" stop-color="#dff1ff"/></linearGradient>
    <linearGradient id="skyEve" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#4f4a9a"/><stop offset=".5" stop-color="#d0708c"/><stop offset="1" stop-color="#ffb36e"/></linearGradient>
    <linearGradient id="skyNight" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#11163e"/><stop offset="1" stop-color="#3d3c80"/></linearGradient>
    <radialGradient id="moonHalo"><stop offset="0" stop-color="#fff6d0" stop-opacity=".55"/><stop offset="1" stop-color="#fff6d0" stop-opacity="0"/></radialGradient>
    <radialGradient id="sunHalo"><stop offset="0" stop-color="#fffbe0" stop-opacity=".95"/><stop offset=".3" stop-color="#fff3b0" stop-opacity=".6"/><stop offset="1" stop-color="#fff3b0" stop-opacity="0"/></radialGradient>
    <clipPath id="glass"><path d="M216 312 L216 172 A54 54 0 0 1 324 172 L324 312 Z"/></clipPath>
    <linearGradient id="leafA" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#93c65a"/><stop offset="1" stop-color="#4c8733"/></linearGradient>
    <linearGradient id="leafB" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#abd46c"/><stop offset="1" stop-color="#5d983b"/></linearGradient>
    <radialGradient id="lampGlow"><stop offset="0" stop-color="#ffdb8e" stop-opacity=".9"/><stop offset=".35" stop-color="#ffc56a" stop-opacity=".38"/><stop offset="1" stop-color="#ffb050" stop-opacity="0"/></radialGradient>
    <radialGradient id="lampPool"><stop offset="0" stop-color="#ffd58a" stop-opacity=".5"/><stop offset="1" stop-color="#ffd58a" stop-opacity="0"/></radialGradient>
    <radialGradient id="bulbGlow"><stop offset="0" stop-color="#ffe9a8" stop-opacity=".85"/><stop offset="1" stop-color="#ffd27a" stop-opacity="0"/></radialGradient>
    <linearGradient id="lampShade" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffe9c4"/><stop offset="1" stop-color="#f6c886"/></linearGradient>
    <linearGradient id="sage" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#617050"/><stop offset=".5" stop-color="#829369"/><stop offset="1" stop-color="#6f8059"/></linearGradient>
    <linearGradient id="sageBox" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#9bb489"/><stop offset="1" stop-color="#6a8560"/></linearGradient>
    <radialGradient id="bedOuter" cx=".5" cy=".25" r=".8"><stop offset="0" stop-color="#a9bf88"/><stop offset="1" stop-color="#5b7647"/></radialGradient>
    <radialGradient id="bedInner" cx=".5" cy=".35" r=".65"><stop offset="0" stop-color="#fffaf0"/><stop offset="1" stop-color="#e2ccaa"/></radialGradient>
    <linearGradient id="patch" gradientUnits="userSpaceOnUse" x1="0" y1="414" x2="0" y2="556"><stop offset="0" stop-color="currentColor" stop-opacity=".95"/><stop offset="1" stop-color="currentColor" stop-opacity=".25"/></linearGradient>
  </defs>

  <g class="room-bg">
    <!-- wall -->
    <rect width="${STAGE_W}" height="${FLOOR_Y}" fill="url(#wall)"/>
    <rect width="${STAGE_W}" height="${FLOOR_Y}" fill="url(#wallDots)" opacity=".1"/>
    <rect width="${STAGE_W}" height="${FLOOR_Y}" fill="url(#wallVig)"/>

    <!-- window -->
    <path d="M210 324 L210 176 A64 64 0 0 1 338 176 L338 324 Z" fill="#5a2a12" opacity=".22"/>
    <path d="M206 320 L206 172 A64 64 0 0 1 334 172 L334 320 Z" fill="url(#wood)"/>
    <g class="win" clip-path="url(#glass)">
      <rect class="sky sky-day" x="210" y="100" width="120" height="220" fill="url(#skyDay)"/>
      <rect class="sky sky-eve" x="210" y="100" width="120" height="220" fill="url(#skyEve)"/>
      <rect class="sky sky-night" x="210" y="100" width="120" height="220" fill="url(#skyNight)"/>
      <g class="stars" fill="#fff">${stars()}</g>
      <g transform="translate(318 128)"><path class="shooting" d="M0 0 l-26 9" stroke="#fff" stroke-width="1.4" stroke-linecap="round"/></g>
      <g class="moon"><circle cx="298" cy="148" r="30" fill="url(#moonHalo)"/><path transform="translate(298 148)" d="M2 -13 A13 13 0 1 0 13 4 A10.5 10.5 0 0 1 2 -13 Z" fill="#fff5cc"/></g>
      <g class="sun"><circle cx="246" cy="150" r="34" fill="url(#sunHalo)"/><circle cx="246" cy="150" r="11" fill="#fffbe6"/></g>
      <g class="clouds">
        <g class="cloud c1"><ellipse cx="300" cy="186" rx="22" ry="7"/><ellipse cx="290" cy="181" rx="11" ry="7.5"/><ellipse cx="306" cy="181" rx="9" ry="6"/></g>
        <g class="cloud c2"><ellipse cx="236" cy="216" rx="17" ry="5.5"/><ellipse cx="230" cy="212" rx="8" ry="5.5"/></g>
      </g>
      <path class="city far" d="M210 320 V268 H224 V252 H240 V272 H252 V244 H262 V236 H274 V262 H288 V250 H304 V270 H316 V258 H330 V320 Z"/>
      <path class="city near" d="M210 320 V286 H222 V274 H236 V292 H250 V266 H266 V288 H278 V278 H296 V262 H308 V284 H322 V296 H330 V320 Z"/>
      <g class="city-lights" fill="#ffd27a">
        <rect x="226" y="280" width="3.5" height="4.5"/><rect x="254" y="272" width="3.5" height="4.5"/><rect x="259" y="282" width="3.5" height="4.5"/><rect x="284" y="286" width="3.5" height="4.5"/><rect x="299" y="268" width="3.5" height="4.5"/><rect x="302" y="279" width="3.5" height="4.5"/><rect x="314" y="290" width="3.5" height="4.5"/><rect x="244" y="250" width="3" height="4"/><rect x="266" y="244" width="3" height="4"/><rect x="292" y="256" width="3" height="4"/>
      </g>
      <rect class="rain-dim" x="210" y="100" width="120" height="220" fill="#56617e"/>
      <g class="rain" stroke="#dbe8ff" stroke-width="1.3" stroke-linecap="round">${rain()}</g>
      <path d="M228 320 L262 100 H282 L248 320 Z M262 320 L296 100 H304 L270 320 Z" fill="#fff" opacity=".1"/>
      <path d="M216 312 L216 172 A54 54 0 0 1 324 172 L324 312 Z" fill="none" stroke="#2a1208" stroke-width="7" opacity=".28"/>
    </g>
    <path d="M270 116 V312 M216 214 H324" stroke="#7d5039" stroke-width="5.5"/>
    <path d="M206 320 L206 172 A64 64 0 0 1 334 172" fill="none" stroke="#c08a66" stroke-width="1.6" opacity=".7"/>
    <rect x="194" y="322" width="152" height="6" rx="3" fill="#5a2a12" opacity=".3"/>
    <rect x="194" y="311" width="152" height="13" rx="5" fill="url(#cream)"/>
    <rect x="198" y="312.5" width="144" height="2.5" rx="1.2" fill="#fff" opacity=".7"/>
    <!-- sill flowers -->
    <ellipse cx="307" cy="312" rx="15" ry="2.6" fill="#5a2a12" opacity=".25"/>
    <path d="M296 296 h22 l-3.5 16 h-15 z" fill="#c9684a"/><path d="M296 296 h22 v4 h-22 z" fill="#de8160"/>
    <path d="M303 296 q-3 -8 -7 -10 M308 296 q0 -10 3 -13 M312 296 q4 -6 8 -7" stroke="#5f8a3c" stroke-width="2" fill="none"/>
    <circle cx="296" cy="284" r="5.5" fill="#b78ce0"/><circle cx="311" cy="281" r="6" fill="#9f75d4"/><circle cx="320" cy="288" r="5" fill="#c29bea"/><circle cx="304" cy="289" r="4.5" fill="#a981dc"/>
    <circle cx="311" cy="281" r="2" fill="#ffe08a"/><circle cx="296" cy="284" r="1.8" fill="#ffe08a"/><circle cx="320" cy="288" r="1.6" fill="#ffe08a"/>

    ${garland()}

    <!-- pictures -->
    <rect x="111" y="131" width="56" height="70" rx="4" fill="#5a2a12" opacity=".22"/>
    <rect x="108" y="128" width="56" height="70" rx="4" fill="url(#wood)"/>
    <rect x="114" y="134" width="44" height="58" rx="2" fill="#f6e4ca"/>
    <path d="M126 186 C 124 171 128 162 133 158 L 131 147 L 137 153.5 L 143 153.5 L 147 147 L 146 158 C 151 164 153 175 149 186 Z" fill="#b06a4c" opacity=".8"/>
    <path d="M114 134 h44 l-44 30 z" fill="#fff" opacity=".18"/>
    <circle cx="189" cy="161" r="18" fill="#5a2a12" opacity=".2"/>
    <circle cx="187" cy="158" r="18" fill="url(#wood)"/><circle cx="187" cy="158" r="13.5" fill="#dbe7c8"/>
    ${PAW(187, 160, 0.95, '#7d9466')}

    <!-- shelf -->
    <rect x="100" y="259" width="100" height="5" rx="2" fill="#5a2a12" opacity=".22"/>
    <rect x="106" y="222" width="9" height="30" rx="1.5" fill="#7d9466"/><rect x="107.5" y="227" width="6" height="2" fill="#dbe7c8"/>
    <rect x="116" y="226" width="8" height="26" rx="1.5" fill="#c9684a"/>
    <rect x="125" y="219" width="10" height="33" rx="1.5" fill="#e3b04b"/><rect x="126.5" y="225" width="7" height="2" fill="#fff3d0"/>
    <rect x="139" y="225" width="8" height="28" rx="1.5" fill="#8a5a8c" transform="rotate(15 143 252)"/>
    <path d="M172 240 h18 l-2.5 12 h-13 z" fill="#f2e6d8"/>
    <ellipse cx="181" cy="230" rx="6.5" ry="11" fill="url(#leafA)"/><path d="M181 220 v20 M177.5 224 v14 M184.5 224 v14" stroke="#3f7029" stroke-width=".8" opacity=".6"/>
    <circle cx="181" cy="218.5" r="2.6" fill="#ff9fb0"/>
    <rect x="98" y="252" width="102" height="7" rx="2.5" fill="url(#wood)"/><rect x="100" y="252.6" width="98" height="1.6" rx=".8" fill="#c79a78" opacity=".8"/>

    <!-- dresser -->
    <ellipse cx="24" cy="414" rx="58" ry="8" fill="url(#ao)"/>
    <rect x="-12" y="304" width="76" height="110" rx="7" fill="url(#sage)"/>
    <rect x="-4" y="318" width="60" height="40" rx="5" fill="#6d7d57" stroke="#55633f" stroke-width="2"/>
    <rect x="-4" y="364" width="60" height="40" rx="5" fill="#6d7d57" stroke="#55633f" stroke-width="2"/>
    <rect x="-2" y="320" width="56" height="3" rx="1.5" fill="#fff" opacity=".14"/><rect x="-2" y="366" width="56" height="3" rx="1.5" fill="#fff" opacity=".14"/>
    <circle cx="44" cy="338" r="4.8" fill="#e0bd84"/><circle cx="42.8" cy="336.8" r="1.6" fill="#fff" opacity=".7"/>
    <circle cx="44" cy="384" r="4.8" fill="#e0bd84"/><circle cx="42.8" cy="382.8" r="1.6" fill="#fff" opacity=".7"/>
    <rect x="-16" y="296" width="84" height="11" rx="4.5" fill="#93a67a"/><rect x="-14" y="297" width="80" height="2.4" rx="1.2" fill="#fff" opacity=".3"/>
    <path d="M16 278 h26 l-3.5 18 h-19 z" fill="#d97a5a"/><path d="M16 278 h26 v4.5 h-26 z" fill="#ea9070"/>
    <g class="pilea"><path d="M29 278 q-8 -14 -15 -17 M29 278 q-2 -18 2 -26 M29 278 q9 -12 16 -14 M29 278 q-12 -6 -18 -4" stroke="#5f8a3c" stroke-width="1.8" fill="none"/>
      <circle cx="13" cy="260" r="6.5" fill="url(#leafB)"/><circle cx="31" cy="250" r="7.5" fill="url(#leafA)"/><circle cx="46" cy="263" r="6.5" fill="url(#leafB)"/><circle cx="10" cy="273" r="5" fill="url(#leafA)"/></g>

    <!-- hanging plant -->
    <path d="M50 0 L34 46 M50 0 L66 46 M50 0 V46" stroke="#b8946e" stroke-width="1.2"/>
    <g class="vines">${vines()}</g>
    <path d="M30 46 h40 l-5 28 h-30 z" fill="#f7ecde"/><path d="M30 46 h40 v6 h-40 z" fill="#e6d6c2"/>
    <path d="M36 52 l-3 22 h6 z" fill="#fff" opacity=".5"/>

    <!-- floor lamp (pole + wall glow; shade drawn after) -->
    <circle class="lamp-glow" cx="374" cy="200" r="178" fill="url(#lampGlow)"/>
    <path d="M374 424 V212" stroke="#6f4737" stroke-width="4.6"/>

    <!-- baseboard + floor -->
    <rect y="${FLOOR_Y - 13}" width="${STAGE_W}" height="15" fill="#d99d74"/>
    <rect y="${FLOOR_Y - 13}" width="${STAGE_W}" height="2.4" fill="#f4caa3"/>
    <rect y="${FLOOR_Y}" width="${STAGE_W}" height="${STAGE_H - FLOOR_Y}" fill="url(#floor)"/>
    <path d="${floorLines()}" stroke="#8a4126" stroke-width="1.5" opacity=".34"/>
    <path d="${floorLines()}" stroke="#ffd0a8" stroke-width=".7" opacity=".22" transform="translate(1 1.4)"/>
    <rect y="${FLOOR_Y}" width="${STAGE_W}" height="46" fill="url(#floorShade)"/>
    <ellipse cx="374" cy="424" rx="24" ry="6" fill="#5c392c"/><ellipse cx="374" cy="422.5" rx="20" ry="4" fill="#7a5040"/>

    <!-- rug -->
    <ellipse cx="200" cy="570" rx="184" ry="56" fill="url(#ao)" opacity=".8"/>
    <ellipse cx="200" cy="562" rx="172" ry="50" fill="#dcc296"/>
    <ellipse cx="200" cy="559" rx="170" ry="48.5" fill="#ecd7b0"/>
    <ellipse cx="200" cy="559" rx="158" ry="43.5" fill="none" stroke="#cb7c5c" stroke-width="6"/>
    <ellipse cx="200" cy="559" rx="145" ry="38.5" fill="none" stroke="#b9603f" stroke-width="2.2" stroke-dasharray="1.5 7.5" stroke-linecap="round"/>
    <ellipse cx="200" cy="559" rx="136" ry="35" fill="#f6e7c9"/>
    <ellipse cx="200" cy="559" rx="64" ry="15.5" fill="none" stroke="#e2cba2" stroke-width="3"/>

    <!-- window light on the floor, lamp pool -->
    <g class="sunpatch" fill="url(#patch)">
      <polygon points="226,414 269,414 222,480 168,480"/><polygon points="277,414 320,414 286,480 231,480"/>
      <polygon points="163,487 217,487 176,552 108,552"/><polygon points="226,487 282,487 252,552 186,552"/>
    </g>
    <ellipse class="lamp-pool" cx="326" cy="476" rx="150" ry="58" fill="url(#lampPool)"/>

    <!-- lamp shade -->
    <path d="M340 214 L408 214 L396 164 L352 164 Z" fill="url(#lampShade)"/>
    <path d="M352 164 h44 l1.5 6 h-47 z" fill="#fff" opacity=".35"/>
    <ellipse class="lamp-bulb" cx="374" cy="214" rx="31" ry="5.5" fill="#fff6d2"/>

    <g class="motes" fill="#fff8dc">${motes()}</g>
  </g>

  <!-- litter box -->
  <g transform="translate(-252 14)"><g class="litter">
    <ellipse cx="322" cy="464" rx="68" ry="10" fill="url(#ao)"/>
    <path d="M266 450 L278 423 H366 L378 450 Z" fill="#7a9370"/>
    <ellipse cx="322" cy="432" rx="47" ry="7.5" fill="#f0deb6"/>
    <path d="M286 431 q10 -3 20 0 M318 434 q12 -3 24 0 M300 436 q8 -2 16 0" stroke="#d9c294" stroke-width="1.2" fill="none"/>
    <g class="litter-dirt" fill="#96744c">
      <ellipse class="d1" cx="300" cy="431" rx="6" ry="2.7"/><ellipse class="d2" cx="332" cy="434" rx="5.5" ry="2.5"/>
      <ellipse class="d3" cx="348" cy="430" rx="6" ry="2.6"/><ellipse class="d4" cx="315" cy="428" rx="4.5" ry="2.1"/>
    </g>
    <path d="M264 449 H380 L376 466 Q322 474 268 466 Z" fill="url(#sageBox)"/>
    <path d="M264 449 H380" stroke="#c3d6b2" stroke-width="3" stroke-linecap="round"/>
    ${PAW(322, 460, 0.55, '#5c7752')}
    <g class="stink" stroke="#9db36f" stroke-width="2.6" fill="none" stroke-linecap="round">
      <path d="M302 416 q -5 -8 0 -16 q 5 -8 0 -16"/><path d="M322 412 q -5 -8 0 -16 q 5 -8 0 -16"/><path d="M342 416 q -5 -8 0 -16 q 5 -8 0 -16"/>
    </g>
  </g></g>

  <!-- bed (back half; the front rim lives in the front layer so the cat nests inside) -->
  <g class="bed" transform="translate(8 -14)">
    <ellipse cx="296" cy="590" rx="88" ry="16" fill="url(#ao)"/>
    <ellipse cx="296" cy="566" rx="78" ry="30" fill="url(#bedOuter)"/>
    <ellipse cx="296" cy="566" rx="68" ry="24.5" fill="none" stroke="#c4d6a6" stroke-width="1.4" stroke-dasharray="3 6" opacity=".7"/>
    <ellipse cx="296" cy="563" rx="58" ry="18" fill="url(#bedInner)"/>
    <ellipse cx="296" cy="567" rx="42" ry="10" fill="url(#ao)" opacity=".45"/>
  </g>

  <image class="prop-art litter-clean-art" x="0" y="390" width="140" height="92" preserveAspectRatio="xMidYMax meet"/>
  <image class="prop-art litter-dirty-art" x="0" y="390" width="140" height="92" preserveAspectRatio="xMidYMax meet"/>
  <image class="prop-art bed-art" x="214" y="478" width="180" height="110" preserveAspectRatio="xMidYMax meet"/>
</svg>`;

const FRONT_SVG = /* svg */ `
<svg class="front-svg" viewBox="0 0 ${STAGE_W} ${STAGE_H}" preserveAspectRatio="none">
  <defs>
    <linearGradient id="bowl" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff6e6"/><stop offset="1" stop-color="#d8bb94"/></linearGradient>
    <radialGradient id="kibble" cx=".35" cy=".3" r=".75"><stop offset="0" stop-color="#e09a56"/><stop offset="1" stop-color="#8c471d"/></radialGradient>
    <linearGradient id="feather" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#e0c4ff"/><stop offset="1" stop-color="#8656d6"/></linearGradient>
    <radialGradient id="fao"><stop offset="0" stop-color="#3a1808" stop-opacity=".45"/><stop offset="1" stop-color="#3a1808" stop-opacity="0"/></radialGradient>
    <radialGradient id="giftGlow"><stop offset="0" stop-color="#fff2a8" stop-opacity=".9"/><stop offset="1" stop-color="#ffd86a" stop-opacity="0"/></radialGradient>
    <linearGradient id="bedRim" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#9fb57f"/><stop offset="1" stop-color="#5b7647"/></linearGradient>
  </defs>

  <g class="bed-front" transform="translate(8 -14)">
    <path d="M218 566 A78 30 0 0 0 374 566 A78 13 0 0 1 218 566 Z" fill="url(#bedRim)"/>
    <path d="M222 570 A76 12 0 0 0 370 570" fill="none" stroke="#c9dbab" stroke-width="2" opacity=".6" stroke-linecap="round"/>
  </g>

  <g transform="translate(${BOWL.x} ${BOWL.y + 8})"><g class="bowl">
    <ellipse cx="0" cy="16" rx="50" ry="9" fill="url(#fao)"/>
    <ellipse cx="0" cy="-8" rx="37" ry="9.5" fill="#9d704a"/>
    <g class="kibble">
      <ellipse cx="0" cy="-10" rx="31" ry="8" fill="url(#kibble)"/>
      <circle cx="-15" cy="-14" r="5.2" fill="url(#kibble)"/><circle cx="-3" cy="-17.5" r="5.8" fill="url(#kibble)"/><circle cx="10" cy="-15.5" r="5.2" fill="url(#kibble)"/>
      <circle cx="-9" cy="-22" r="4.8" fill="url(#kibble)"/><circle cx="4" cy="-24" r="4.8" fill="url(#kibble)"/><circle cx="19" cy="-11.5" r="4.4" fill="url(#kibble)"/><circle cx="-22" cy="-10" r="4" fill="url(#kibble)"/>
    </g>
    <path d="M-39 -8 Q -37 17 0 19 Q 37 17 39 -8 Q 0 5 -39 -8 Z" fill="url(#bowl)"/>
    <path d="M-35 -3 Q -32 11 -14 15.5 Q -27 8 -29 -2 Z" fill="#fff" opacity=".65"/>
    <ellipse cx="0" cy="-8" rx="38" ry="9.8" fill="none" stroke="#fffaf0" stroke-width="3"/>
    ${PAW(2, 8, 0.75, '#b0835c')}
  </g></g>
  <image class="prop-art bowl-full-art" x="32" y="526" width="100" height="72" preserveAspectRatio="xMidYMax meet"/>
  <image class="prop-art bowl-empty-art" x="32" y="526" width="100" height="72" preserveAspectRatio="xMidYMax meet"/>

  <g class="gift" transform="translate(${GIFT.x} ${GIFT.y})">
    <circle class="gift-glow" cx="0" cy="-8" r="34" fill="url(#giftGlow)"/>
    <ellipse cx="0" cy="7" rx="20" ry="5" fill="url(#fao)"/>
    <text class="gift-emoji" x="0" y="4" text-anchor="middle" font-size="32">🎁</text>
    <g class="gift-sparkle" fill="#fff6c8">
      <path d="M-24 -28 l3 7 7 3 -7 3 -3 7 -3 -7 -7 -3 7 -3 z"/><path d="M22 -36 l2 5 5 2 -5 2 -2 5 -2 -5 -5 -2 5 -2 z"/><path d="M26 -6 l1.6 4 4 1.6 -4 1.6 -1.6 4 -1.6 -4 -4 -1.6 4 -1.6 z"/>
    </g>
  </g>

  <g class="toy">
    <path class="toy-string" d="" stroke="#5b3a2e" stroke-width="2.2" fill="none" stroke-linecap="round"/>
    <g class="toy-feather">
      <circle r="4" fill="#ffd86a"/><circle cx="-1.2" cy="-1.2" r="1.3" fill="#fff" opacity=".8"/>
      <path d="M0 3 C -11 13 -15 33 -6 50 C 0 37 2 19 0 3 Z" fill="url(#feather)"/>
      <path d="M0 3 C 11 15 13 33 4 48 C 0 35 -1 19 0 3 Z" fill="#bb90f2"/>
      <path d="M0 3 L -1 51" stroke="#f3e8ff" stroke-width="1.4"/>
    </g>
  </g>
</svg>`;

export type Weather = 'clear' | 'rain';

export class Room {
  stage: HTMLDivElement;
  back: HTMLDivElement;
  catLayer: HTMLDivElement;
  front: SVGSVGElement;
  fx: HTMLDivElement;
  private bgImg: HTMLImageElement;
  private kibble: SVGGElement;
  private dirt: SVGElement[];
  private toyEl: SVGGElement;
  private toyString: SVGPathElement;
  private toyFeather: SVGGElement;
  private bowlFill = -1;
  scale = 1;
  offX = 0;
  offY = 0;

  constructor(private host: HTMLElement) {
    this.stage = document.createElement('div');
    this.stage.className = 'stage';
    this.stage.innerHTML = `
      <div class="layer back"><img class="room-img" alt="">${ROOM_SVG}</div>
      <div class="layer cat-layer"></div>
      <div class="layer front">${FRONT_SVG}</div>
      <div class="layer light"><i class="l-eve"></i><i class="l-night"></i><i class="l-off"></i><i class="l-lamp"></i><i class="l-rain"></i><i class="l-vig"></i></div>
      <div class="layer fx"></div>`;
    host.appendChild(this.stage);
    this.back = this.stage.querySelector('.back')!;
    this.catLayer = this.stage.querySelector('.cat-layer')!;
    this.front = this.stage.querySelector('.front-svg')!;
    this.fx = this.stage.querySelector('.fx')!;
    this.bgImg = this.stage.querySelector('.room-img')!;
    this.kibble = this.front.querySelector('.kibble')!;
    this.dirt = [...this.back.querySelectorAll<SVGElement>('.litter-dirt ellipse')];
    this.toyEl = this.front.querySelector('.toy')!;
    this.toyString = this.front.querySelector('.toy-string')!;
    this.toyFeather = this.front.querySelector('.toy-feather')!;
    new ResizeObserver(() => this.fit()).observe(host);
    this.fit();
  }

  /** Scale the 400x620 stage to cover the host, anchored bottom-centre. */
  fit() {
    const W = this.host.clientWidth, H = this.host.clientHeight;
    this.scale = Math.max(W / STAGE_W, H / STAGE_H);
    this.offX = (W - STAGE_W * this.scale) / 2;
    this.offY = H - STAGE_H * this.scale - 22; // the panel overlaps the scene bottom
    this.stage.style.transform = `translate(${this.offX}px, ${this.offY}px) scale(${this.scale})`;
  }

  toStage(cx: number, cy: number) {
    const r = this.host.getBoundingClientRect();
    return { x: (cx - r.left - this.offX) / this.scale, y: (cy - r.top - this.offY) / this.scale };
  }
  toClient(x: number, y: number) {
    const r = this.host.getBoundingClientRect();
    return { x: r.left + this.offX + x * this.scale, y: r.top + this.offY + y * this.scale };
  }

  private data(k: string, v: string) { if (this.stage.dataset[k] !== v) this.stage.dataset[k] = v; }
  setTime(t: 'day' | 'eve' | 'night') { this.data('time', t); }
  setLights(on: boolean) { this.data('lights', on ? 'on' : 'off'); }
  setWeather(w: Weather) { this.data('weather', w); }
  setInBed(v: boolean) { this.data('inbed', String(v)); }
  /** The cat is painted art: soften the vector room behind it (depth of field). */
  setArtCat(v: boolean) { if (this.stage.classList.contains('art-cat') !== v) this.stage.classList.toggle('art-cat', v); }
  /** The bowl, bed and litter box are real 3D objects (cat3dview.ts): hide the drawn ones. */
  setProps3D(v: boolean) { if (this.stage.classList.contains('props-3d') !== v) this.stage.classList.toggle('props-3d', v); }
  /** Subtle depth: layers drift a few px against each other. nx, ny in -1..1 */
  setParallax(nx: number, ny: number) {
    this.stage.style.setProperty('--px', nx.toFixed(3));
    this.stage.style.setProperty('--py', ny.toFixed(3));
  }

  setBowl(fill: number) {
    const f = Math.round(fill * 40) / 40;
    if (f === this.bowlFill) return;
    this.bowlFill = f;
    this.kibble.style.opacity = f > 0.02 ? '1' : '0';
    this.kibble.style.transform = `translateY(${(1 - f) * 12}px) scaleY(${0.3 + f * 0.7})`;
    this.data('bowl', f > 0.02 ? 'full' : 'empty');
  }
  bounceBowl() {
    const b = this.front.querySelector<SVGGElement>('.bowl')!;
    b.classList.remove('bounce'); void b.getBoundingClientRect(); b.classList.add('bounce');
  }
  setClean(v: number) {
    const dirt = Math.ceil((100 - v) / 22); // 0..4 clumps
    this.dirt.forEach((e, i) => { const o = i < dirt ? '1' : '0'; if (e.style.opacity !== o) e.style.opacity = o; });
    this.data('stinky', String(v < 25));
    this.data('litter', v < 50 ? 'dirty' : 'clean');
  }
  setGift(emoji: string | null) {
    const g = this.front.querySelector<SVGGElement>('.gift')!;
    if (g.classList.contains('show') === !!emoji) return;
    g.classList.toggle('show', !!emoji);
    if (emoji) g.querySelector('text')!.textContent = emoji;
  }
  giftEl() { return this.front.querySelector<SVGGElement>('.gift')!; }

  /** Feather toy at a stage point; the string hangs from off-screen top-right. */
  setToy(p: { x: number; y: number } | null) {
    this.toyEl.classList.toggle('show', !!p);
    if (!p) return;
    const sx = 430, sy = -20;
    const mx = (sx + p.x) / 2, my = Math.max(sy, p.y) - 40;
    this.toyString.setAttribute('d', `M${sx} ${sy} Q ${mx} ${my} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`);
    this.toyFeather.setAttribute('transform', `translate(${p.x.toFixed(1)} ${p.y.toFixed(1)}) rotate(${Math.max(-40, Math.min(40, (p.x - 200) / 6)).toFixed(1)})`);
  }

  /** Painted props (see ASSETS.md). A missing variant falls back to its pair. */
  setPropArt(p: Partial<Record<'bowlFull' | 'bowlEmpty' | 'litterClean' | 'litterDirty' | 'bed', string | null>>) {
    const slots: Array<[string, string | null | undefined, string]> = [
      ['.bowl-full-art', p.bowlFull ?? p.bowlEmpty, 'art-bowl'],
      ['.bowl-empty-art', p.bowlEmpty ?? p.bowlFull, 'art-bowl'],
      ['.litter-clean-art', p.litterClean ?? p.litterDirty, 'art-litter'],
      ['.litter-dirty-art', p.litterDirty ?? p.litterClean, 'art-litter'],
      ['.bed-art', p.bed, 'art-bed'],
    ];
    for (const [sel, url, cls] of slots) {
      const el = this.stage.querySelector<SVGImageElement>(sel)!;
      if (url) { el.setAttribute('href', url); this.stage.classList.add(cls); }
    }
  }

  /** Swap the procedural room for a painted background (see ASSETS.md). */
  setBackground(url: string | null, hideProps: boolean, ownLight = true) {
    if (this.stage.classList.contains('has-bg') !== !!url) this.stage.classList.toggle('has-bg', !!url);
    // a picture painted for this time of day brings its own light; a daytime one still gets the evening / night tint
    const lit = !!url && ownLight;
    if (this.stage.classList.contains('bg-lit') !== lit) this.stage.classList.toggle('bg-lit', lit);
    const hp = !!url && hideProps;
    if (this.stage.classList.contains('hide-props') !== hp) this.stage.classList.toggle('hide-props', hp);
    if (url && this.bgImg.getAttribute('src') !== url) this.bgImg.src = url;
  }
}
