// The picture of a paw sole (pink pads on cream fur), for the underside of the cat's paws.
// None of the five reference pictures sees the soles, so the cat build fills them with the cream
// around them. When the owner adds `model-src/paw-sole.png`, `npm run bake` turns it into
// `models/cat/pictures/tex-sole.webp` here and the cat build (models/cat/paint.py, `Soles`)
// lays it over all four soles: the picture's box is stretched over each sole's flat bottom.
import sharp from 'sharp';
import { cutout } from './matte.mjs';

const SIZE = 512;

/**
 * Cut the sole out of its backdrop, crop the picture tightly to it and save it with its
 * outline as alpha. Under the transparent part the colour is the sole's own average, so the
 * build's bilinear lookups at the outline never pull in backdrop grey.
 * Returns the sole's width / height in the source picture.
 */
export async function bakeSole(input, output) {
  const { data, info } = await cutout(input);
  const { width: W, height: H } = info;
  const N = W * H;
  // solid sole only: the feathered fringe and any contact shadow the cutout kept are not part of it
  const solid = (i) => data[i * 4 + 3] > 200 && !(data[i * 4] === 58 && data[i * 4 + 1] === 26 && data[i * 4 + 2] === 10);
  const rows = new Uint32Array(H), cols = new Uint32Array(W);
  const mean = [0, 0, 0];
  let n = 0;
  for (let i = 0; i < N; i++) {
    if (!solid(i)) continue;
    rows[(i / W) | 0]++; cols[i % W]++; n++;
    for (let c = 0; c < 3; c++) mean[c] += data[i * 4 + c];
  }
  if (!n) throw new Error(`${input}: no sole found on the backdrop`);
  // a row or column counts once it has a few solid pixels (stray specks do not)
  const first = (a) => a.findIndex((v) => v > 3), last = (a) => a.length - 1 - [...a].reverse().findIndex((v) => v > 3);
  const x0 = first(cols), x1 = last(cols), y0 = first(rows), y1 = last(rows);
  for (let c = 0; c < 3; c++) mean[c] /= n;
  for (let i = 0; i < N; i++) {
    if (!solid(i) && data[i * 4 + 3] <= 200) data[i * 4 + 3] = 0;
    if (!data[i * 4 + 3]) for (let c = 0; c < 3; c++) data[i * 4 + c] = mean[c];
  }
  const w = x1 - x0 + 1, h = y1 - y0 + 1;
  // colour and outline are scaled as separate pictures: scaled together, the colour is multiplied
  // by the alpha first and comes out black under the transparent part
  const rgbIn = Buffer.alloc(N * 3), alphaIn = Buffer.alloc(N);
  for (let i = 0; i < N; i++) { data.copy(rgbIn, i * 3, i * 4, i * 4 + 3); alphaIn[i] = data[i * 4 + 3]; }
  const crop = (buf, channels) => sharp(buf, { raw: { width: W, height: H, channels } })
    .extract({ left: x0, top: y0, width: w, height: h }).resize(SIZE, SIZE, { fit: 'fill' });
  const rgb = await crop(rgbIn, 3).raw().toBuffer();
  const alpha = await crop(alphaIn, 1).extractChannel(0).raw().toBuffer();    // a grey picture comes out as three channels
  await sharp(rgb, { raw: { width: SIZE, height: SIZE, channels: 3 } }).joinChannel(alpha, { raw: { width: SIZE, height: SIZE, channels: 1 } })
    .webp({ quality: 94, alphaQuality: 100, exact: true }).toFile(output);
  return w / h;
}
