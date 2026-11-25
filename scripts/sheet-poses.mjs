// One-off helper: turn the 2x2 character sheet (front, 3/4, side, back) into
// TEMPORARY game poses, so the character can be judged in the game before the
// real poses are generated. Real files dropped into art-inbox/ simply replace these.
//   node scripts/sheet-poses.mjs art-inbox/reference/barsik-sheet.webp
import sharp from 'sharp';

const sheet = process.argv[2] ?? 'art-inbox/reference/barsik-sheet.webp';
const out = (n) => `art-inbox/cat-${n}.png`;
const Q = {
  front: { left: 0, top: 0, width: 640, height: 590 },
  three: { left: 640, top: 0, width: 614, height: 590 },
  side: { left: 0, top: 600, width: 610, height: 654 },
  back: { left: 640, top: 600, width: 614, height: 654 },
};
const crop = (q) => sharp(sheet).extract(q).png().toBuffer();

const front = await crop(Q.front);
await sharp(front).toFile(out('calm'));
await sharp(await crop(Q.three)).toFile(out('hungry'));   // looks off towards the bowl
await sharp(await crop(Q.three)).toFile(out('play'));
await sharp(await crop(Q.side)).toFile(out('eat'));       // sits at the bowl, facing it
await sharp(await crop(Q.back)).toFile(out('angry'));     // offended: turns its back on you

// Closed-eye variants of the front view (sleep / purr): fur-coloured lids + a lash line.
const { data, info } = await sharp(front).raw().toBuffer({ resolveWithObject: true });
const px = (x, y) => { const i = (Math.round(y) * info.width + Math.round(x)) * info.channels; return `rgb(${data[i]},${data[i + 1]},${data[i + 2]})`; };
const EYES = [{ cx: 214, cy: 187, inner: 1 }, { cx: 342, cy: 186, inner: -1 }];
function lids(kind) {
  const parts = EYES.map((e, n) => {
    const top = px(e.cx, e.cy - 44), outer = px(e.cx - e.inner * 44, e.cy + 4), low = px(e.cx + e.inner * 26, e.cy + 42);
    const arc = kind === 'sleep'
      ? `M${e.cx - 25} ${e.cy + 1} Q ${e.cx} ${e.cy + 19} ${e.cx + 25} ${e.cy + 1}`
      : `M${e.cx - 25} ${e.cy + 9} Q ${e.cx} ${e.cy - 15} ${e.cx + 25} ${e.cy + 9}`;
    return `
      <linearGradient id="g${n}" x1="${e.inner > 0 ? 0 : 1}" y1="0" x2="${e.inner > 0 ? 1 : 0}" y2="1">
        <stop offset="0" stop-color="${outer}"/><stop offset=".45" stop-color="${top}"/><stop offset="1" stop-color="${low}"/>
      </linearGradient>
      <ellipse cx="${e.cx}" cy="${e.cy}" rx="41" ry="38" fill="url(#g${n})" filter="url(#feather)"/>
      <path d="${arc}" fill="none" stroke="#4a2a17" stroke-width="5.5" stroke-linecap="round" filter="url(#soft)"/>`;
  }).join('');
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${info.width}" height="${info.height}">
    <defs>
      <filter id="feather" x="-30%" y="-30%" width="160%" height="160%">
        <feGaussianBlur stdDeviation="3.2" result="b"/>
        <feTurbulence type="fractalNoise" baseFrequency=".5 .9" numOctaves="2" seed="4" result="n"/>
        <feColorMatrix in="n" values="0 0 0 0 .5  0 0 0 0 .28  0 0 0 0 .1  0 0 0 .3 0" result="fur"/>
        <feComposite in="fur" in2="b" operator="in" result="furIn"/>
        <feMerge><feMergeNode in="b"/><feMergeNode in="furIn"/></feMerge>
      </filter>
      <filter id="soft"><feGaussianBlur stdDeviation=".8"/></filter>
    </defs>${parts}</svg>`);
}
for (const kind of ['sleep', 'purr']) {
  await sharp(front).composite([{ input: lids(kind), left: 0, top: 0 }]).png().toFile(out(kind));
}
console.log('Временные позы из листа записаны в art-inbox/: calm, hungry, play, eat, angry, sleep, purr');
