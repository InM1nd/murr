// Little effects drawn over the room in stage units: hearts, sparkles, dust puffs,
// speech bubbles, the scratch flash, glowing eyes. Built once; everything else calls these.

import { t } from '../i18n';
import { platform } from '../platform';
import { sfx } from '../sound';
import { rand, type Ctx } from './context';

export type Fx = ReturnType<typeof createFx>;

export function createFx(ctx: Ctx) {
  const { app, room, cat } = ctx;

  function fx(html: string, x: number, y: number, cls: string, ms = 1400) {
    const el = document.createElement('div');
    el.className = `fx-item ${cls}`;
    el.innerHTML = html;
    el.style.left = `${x}px`;
    el.style.top = `${y}px`;
    room.fx.appendChild(el);
    setTimeout(() => el.remove(), ms);
    return el;
  }
  function headStage() {
    const r = cat.headRect();
    return room.toStage(r.left + r.width / 2, r.top + r.height * 0.35);
  }
  const HEART = `<svg viewBox="0 0 24 24"><path d="M12 21s-8-5.200-8-11a4.600 4.600 0 0 1 8-3 4.600 4.600 0 0 1 8 3c0 5.800-8 11-8 11z" fill="#ff7a8a"/><ellipse cx="8.500" cy="8.500" rx="2.200" ry="1.500" fill="#fff" opacity=".6"/></svg>`;
  const SPARK = `<svg viewBox="0 0 24 24"><path d="M12 2l2.200 7.800L22 12l-7.800 2.200L12 22l-2.200-7.800L2 12l7.800-2.200z" fill="#fff2a8"/></svg>`;
  const SPARK_V = SPARK.replace('#fff2a8', '#e3ccff');
  const HAND = `<svg viewBox="0 0 48 48"><path d="M14 26V13a2.600 2.600 0 0 1 5.200 0v9V9.500a2.600 2.600 0 0 1 5.200 0V22V11a2.600 2.600 0 0 1 5.200 0v12V15a2.600 2.600 0 0 1 5.200 0v14c0 8-5 13-12 13-5 0-8-3-11-7l-5-7a2.500 2.500 0 0 1 4-3z" fill="#ffdcc4" stroke="#d9906e" stroke-width="1.200" stroke-linejoin="round"/></svg>`;
  const BROOM = `<svg viewBox="0 0 48 48"><path d="M34 6L22 26" stroke="#b07a45" stroke-width="3.400" stroke-linecap="round"/><path d="M18 22l9 6-4 13c-6-1-12-5-15-10z" fill="#f2b84b"/><path d="M18 22l9 6" stroke="#c4462e" stroke-width="3.400" stroke-linecap="round"/><path d="M12 31l9 5M14 27l10 6M10 35l8 4" stroke="#c98a2a" stroke-width="1.200"/></svg>`;

  function hearts(n = 1) {
    const h = headStage();
    for (let i = 0; i < n; i++) {
      const el = fx(HEART, h.x + rand(-38, 38), h.y - 8, 'heart', 1900);
      el.style.setProperty('--dx', `${rand(-26, 26)}px`);
      el.style.setProperty('--rot', `${rand(-25, 25)}deg`);
      el.style.animationDelay = `${i * 130}ms`;
    }
  }
  function bubble(text: string) {
    if (room.fx.querySelector('.bubble')) return;
    const h = headStage();
    fx(text, Math.min(330, h.x + 50), h.y - 46, 'bubble', 1800);
  }
  function sparkles(x: number, y: number, n = 6, spread = 55) {
    for (let i = 0; i < n; i++) {
      const el = fx(SPARK, x + rand(-spread, spread), y + rand(-20, 20), 'spark', 1300);
      el.style.animationDelay = `${i * 70}ms`;
    }
  }
  function puffs(x: number, y: number, n = 4) {
    for (let i = 0; i < n; i++) {
      const el = fx('<i></i>', x + rand(-22, 22), y + rand(-4, 4), 'puff', 750);
      el.style.setProperty('--dx', `${rand(-26, 26)}px`);
      el.style.setProperty('--dy', `${rand(-26, -8)}px`);
    }
  }
  function scratchFx() {
    const el = document.createElement('div');
    el.className = 'scratch';
    el.innerHTML = `<svg viewBox="0 0 100 100" preserveAspectRatio="none"><path d="M30 10 L58 80 M42 8 L70 78 M54 10 L82 76" stroke="#e5484d" stroke-width="2.600" stroke-linecap="round" fill="none"/></svg>`;
    app.appendChild(el);
    app.classList.remove('shake'); void app.offsetWidth; app.classList.add('shake');
    platform.haptic('heavy');
    setTimeout(() => el.remove(), 1100);
    const h = headStage();
    fx(t.say.scratch, h.x, h.y - 64, 'pop warn', 1200);
    sfx.hiss();
  }

  // eyes that glow in the dark
  const glows = [0, 1].map(() => {
    const el = document.createElement('div');
    el.className = 'fx-item eyeglow';
    room.fx.appendChild(el);
    return el;
  });
  function updateEyeGlow(on: boolean) {
    if (on) {
      cat.eyeRects().forEach((r, i) => {
        const p = room.toStage(r.left + r.width / 2, r.top + r.height / 2);
        glows[i].style.left = `${p.x.toFixed(1)}px`;
        glows[i].style.top = `${p.y.toFixed(1)}px`;
      });
    }
    glows.forEach((g) => g.classList.toggle('on', on));
  }

  return { fx, headStage, hearts, bubble, sparkles, puffs, scratchFx, updateEyeGlow, SPARK_V, HAND, BROOM };
}
