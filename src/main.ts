// Entry point: builds the game, the room, the cat and the interface, then hands them to
// the parts in src/app/ (effects, actions, input, the once-a-second life, the frame loop).

import '@fontsource-variable/nunito/wght.css';
import './style.css';
import './ui-felt.css';
import { registerSW } from 'virtual:pwa-register';
import { initAmbient } from './app/ambient';
import { createActions, type Actions } from './app/actions';
import { loadArt } from './app/art';
import type { Ctx } from './app/context';
import { createFx } from './app/fx';
import { initInput } from './app/input';
import { createCatLife } from './app/life';
import { startLoop } from './app/loop';
import { weather } from './app/weather';
import { CatView } from './cat';
import { Game } from './game';
import { Hud } from './hud';
import { lang, t } from './i18n';
import { initPlatform, platform } from './platform';
import { Room } from './room';
import { createPusher, pullCloud } from './save/cloud';
import { sfx } from './sound';

registerSW({ immediate: true });

/** Runs once: find out where we are, fetch a newer save if the cloud has one, then start the game. */
async function boot() {
  await initPlatform();
  platform.start();
  if (platform.cloud) await pullCloud(platform.cloud, platform.kv);

  const params = new URLSearchParams(location.search);
  const app = document.querySelector<HTMLElement>('#app')!;
  const scene = document.querySelector<HTMLElement>('#scene')!;
  app.classList.add('booting');
  setTimeout(() => app.classList.remove('booting'), 300);

  // The game reports through toasts and the interface triggers actions, so each needs the
  // other before it exists: both go through these late-bound references.
  let toasts: Hud | null = null;
  let actions: Actions | null = null;
  const game = new Game((text, kind) => toasts?.toast(text, kind));
  const room = new Room(scene);
  const cat = new CatView(room.catLayer);
  const hud = (toasts = new Hud(app, game, (a) => actions?.onAction(a), () => game.forceGift()));
  document.documentElement.lang = lang;

  const ctx: Ctx = {
    app, scene, params, game, room, cat, hud,
    // Real 3D cat if the model is there (?cat=2d keeps the pictures, ?cat=svg the drawn one).
    catMode: params.get('cat') ?? '3d',
    shared: {
      toy: { x: 252, y: 420 }, toyVel: 0, lastPointer: 0, combo: 0, lastPounceAt: 0, bowlHold: 0,
      weather: weather(params.get('weather')), art: {},
    },
  };
  if (params.has('debug')) {
      Object.assign(window, { game, cat, room, sfx, ctx, platform });
    void import('./cat3d').then((m) => Object.assign(window, { POSES: m.POSES }));
  }
  if (ctx.catMode === '3d') {
    void cat.enable3D().then((ok) => {
      if (ok && params.has('debug')) void import('./dev/recorder').then((m) => m.attachRecorder(cat.view3d!));
    });
  }
  loadArt(ctx);
  window.addEventListener('pointerdown', () => sfx.unlock(), { passive: true });

  const effects = createFx(ctx);
  actions = createActions(ctx, effects);
  const catLife = createCatLife(ctx);
  const input = initInput(ctx, effects, actions, catLife);
  initAmbient(ctx, effects);
  startLoop(ctx, effects, catLife);

  if (game.isNew) {
    hud.showIntro(() => {
      sfx.unlock();
      setTimeout(() => { cat.boop(); effects.hearts(3); sfx.meow('happy'); cat.meow('happy'); effects.bubble(t.say.meow); }, 350);
      hud.toast(t.intro.lookingAround(game.s.cat.name), 'good');
      // the bowl, box, lamp and bed can be tapped: show it once
      setTimeout(() => input.highlightThings(), 1600);
    });
  } else if (game.absentReport) {
    setTimeout(() => hud.toast(game.absentReport!), 600);
  }

  if (platform.cloud) {
    const pusher = createPusher(platform.cloud, Date.now);
    game.afterSave = (json) => pusher.push(json);
    platform.onPause(() => pusher.flush());     // registered after the game's own save-on-pause, so it sends that save
  }
}
void boot();
