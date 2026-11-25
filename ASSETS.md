# Арт для Барсика: как заменить процедурную графику на нарисованную

> **Быстрый путь:** промпты из [ART-PROMPTS.md](ART-PROMPTS.md), картинки в `art-inbox/`, затем `npm run art`.
> Скрипт сам вырежет фон, подгонит размеры и сгенерирует `manifest.json`. Ниже описано, как это устроено.
>
> Поддерживаются и нарисованные предметы (`props` в манифесте): `bowlFull`, `bowlEmpty`,
> `litterClean`, `litterDirty`, `bed`. Они остаются интерактивными: миска пустеет, лоток пачкается.

Сейчас и комната, и кот нарисованы кодом (SVG). Игра уже умеет подхватывать
нарисованный арт. Достаточно положить файлы в `public/art/` и создать
`public/art/manifest.json` (пример в `public/art/manifest.example.json`).
Всё, чего нет в манифесте, продолжит рисоваться кодом, поэтому заменять можно по одному файлу.

```
public/art/
  manifest.json
  rooms/soft-clay-day.webp     ← фон комнаты, 800×1240 (соотношение 400:620)
  rooms/soft-clay-eve.webp
  rooms/soft-clay-night.webp
  cat/calm.webm                ← клип кота с прозрачным фоном, 536×536
  cat/sleep.webm …
```

## Правила для фонов

- Размер **800×1240** или **1200×1860** (соотношение 400:620), формат WebP.
- Низ картинки — это пол. Кот стоит лапами примерно на **93% высоты** по центру.
- Если `"hideProceduralProps": false`, то миска, лоток и лежанка остаются
  интерактивными SVG поверх фона. Тогда **не рисуй их на фоне**.
- Нужны три версии одного кадра: день, вечер и ночь. Отличаются только свет и окно.

## Правила для кота

- Квадрат **536×536**, прозрачный фон, кот по центру, лапы у нижнего края (~2% отступ).
- Формат: `webm` (VP9 с альфа-каналом) для анимации или `webp`/`png` для статичной позы.
  Safari не понимает альфу в webm, поэтому для iPhone нужны `.mov` (HEVC с альфой)
  или анимированный `webp`.
- Настроения (ключи в манифесте): `calm`, `hungry`, `angry`, `purr`, `eat`,
  `play`, `sleep`, `sleepy`.
- Клип должен бесшовно зацикливаться (2–4 секунды).

## Как сохранить одного и того же кота во всех позах

1. Сначала сгенерируй **character sheet**: один лист, кот спереди, сбоку и сзади, без фона.
2. Каждую следующую позу генерируй, **прикладывая этот лист как референс**.
3. Убирай фон (remove.bg, Photoshop или аналог), выравнивай масштаб по линии лап.
4. Для анимации годится image-to-video (Runway, Kling, Luma): загружаешь позу и просишь
   «subtle idle loop, breathing, tail sway, static camera, seamless loop».

---

## Промпты

### Общий стиль (добавляй в каждый промпт)
```
cozy stylized 3D cartoon render, soft clay-like materials, Pixar-style lighting,
warm amber lamp light, soft global illumination, gentle rim light, shallow depth of field,
pastel terracotta and sage green palette, high detail, clean silhouette
```

### Character sheet кота
```
Character turnaround sheet of a chubby cute ginger tabby cat named Barsik:
orange fur with darker orange stripes, white chest and white paws, white muzzle,
large round green eyes, pink nose, slightly oversized head, fluffy tail with white tip.
Front view, 3/4 view, side view, back view, neutral sitting pose,
plain light grey background, consistent proportions. [общий стиль]
```

### Позы кота (по референсу, прозрачный или однотонный фон)
| ключ | промпт |
|---|---|
| `calm` | sitting upright, relaxed, looking at the viewer with a soft smile, tail curled around paws |
| `hungry` | sitting, looking up at the viewer, mouth open meowing, big pleading eyes, ears forward |
| `angry` | standing sideways, back slightly arched, ears flattened back, narrowed eyes, frowning, tail lashing, fur slightly puffed |
| `purr` | sitting, eyes closed in bliss, head tilted, tiny smile, tail up, small floating hearts |
| `eat` | crouched over a food bowl, head down, eating happily, eyes closed |
| `play` | play-bow pose, front paws stretched, rear up, huge pupils, tail swishing, about to pounce |
| `sleep` | curled up in a tight ball, eyes closed, tail wrapped around body, peaceful |
| `sleepy` | sitting, half-closed eyes, yawning, slightly slouched |

Шаблон:
```
The same ginger tabby cat from the reference sheet, [поза из таблицы],
full body, centered, isolated on a plain flat background, no shadow on background. [общий стиль]
```

### Комната «Soft Clay» (фон, без кота)
```
Vertical 9:14 game background, cozy small room interior, front view, eye-level camera,
empty floor in the lower third (space for a character in the center),
terracotta tiled floor with a round cream rug, warm peach plaster wall,
arched wooden window on the right showing a [DAY: sunny sky / EVENING: sunset sky / NIGHT: starry night sky with crescent moon and city lights],
floor lamp on the right edge, hanging pothos plant top-left, small sage green dresser on the left,
framed cat picture on the wall. No characters, no cat, no bowl, no cat bed, no litter box.
[общий стиль]
```

### Другие комнаты (для прогрессии)
- **Rainy Attic:** `attic room with slanted skylight windows covered in rain drops, blue night, wooden beams, lantern, cozy knitted textures`
- **Midnight Radio:** `retro room at midnight, dark green walls, vintage CRT TV and radio, orange desk lamp, bookshelf, persian rug`
- **Color Block:** `playful bright room, bold yellow, coral and navy color blocks, round shelf niche, terrazzo cat house, sunny`
