// Optional painted art (see ASSETS.md): a manifest lists pictures that replace the drawn
// room, props and cat. Without it the game simply uses what it draws itself.

import type { Mood } from '../game';
import type { Ctx } from './context';

export interface ArtManifest {
  room?: Partial<Record<'day' | 'eve' | 'night', string>>;
  hideProceduralProps?: boolean;
  cat?: Partial<Record<Mood, string>>;
  props?: Partial<Record<'bowlFull' | 'bowlEmpty' | 'litterClean' | 'litterDirty' | 'bed', string>>;
}
export const artUrl = (p?: string) => (p ? `/art/${p}` : null);
// If only some poses are drawn, borrow the closest one instead of mixing in the SVG cat.
const MOOD_FALLBACK: Record<Mood, Mood[]> = {
  calm: [], hungry: ['calm'], angry: ['calm'], purr: ['calm'], eat: ['purr', 'calm'],
  play: ['calm'], sleep: ['sleepy', 'calm'], sleepy: ['calm'],
};
/** The picture for a mood, or null when there is no painted cat at all. */
export function catArt(art: ArtManifest, mood: Mood): string | null {
  const c = art.cat;
  if (!c || !Object.keys(c).length) return null;
  for (const m of [mood, ...MOOD_FALLBACK[mood]]) if (c[m]) return artUrl(c[m]);
  return artUrl(Object.values(c)[0]);
}

/** Fetch the manifest; quietly does nothing when there is none. */
export function loadArt(ctx: Ctx) {
  fetch('/art/manifest.json', { cache: 'no-cache' })
    .then((r) => (r.ok ? r.json() : {}))
    .then((m: ArtManifest) => {
      ctx.shared.art = m;
      ctx.room.setPropArt(Object.fromEntries(Object.entries(m.props ?? {}).map(([k, v]) => [k, artUrl(v)])));
    })
    .catch(() => {});
}
