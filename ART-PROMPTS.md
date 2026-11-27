# Пакет промптов: Барсик в «войлочном» 3D-стиле

Стиль задаёт твой лист персонажа: `art-inbox/reference/barsik-sheet.webp`
(валяная шерсть, мягкий студийный свет, светло-серый фон). Все картинки делаем под него.

## Как работать

1. Генерируй **в одном чате** и **каждый раз прикладывай лист персонажа**: так кот остаётся тем же.
2. Сохраняй картинку **под именем из таблицы** в папку `art-inbox/`.
3. Запусти импорт:
   ```
   npm run art
   ```
   Скрипт уберёт серый фон, оставит мягкую тень под лапами, выровняет размер кота и подключит всё в игру.

**Фон для кота и предметов: такой же светло-серый студийный, как на листе.** Скрипт рассчитан именно на него.
Прозрачный фон тоже подойдёт. Цветной и белый не используй.

## Что уже стоит в игре (временно, из листа)

| состояние | что сейчас | нужна настоящая поза? |
|---|---|---|
| спокоен | вид спереди с листа | нет, уже хорошо |
| мурчит | вид спереди, глаза дорисованы закрытыми | желательно |
| спит | то же, сидя на лежанке | **да, в первую очередь** |
| ест | вид в профиль у миски | да |
| сердится | вид со спины («обиделся») | по желанию, выглядит забавно |
| голоден, играет | вид вполоборота | да |
| сонный | вид спереди | да |

Любой файл с тем же именем в `art-inbox/` заменит временную позу.
Заново создать временные позы из листа: `node scripts/sheet-poses.mjs`.

---

## Шаг 0. Первое сообщение в чате (приложи лист)

```
This is the character sheet for Barsik, the cat in my cozy mobile pet game.
For every image in this chat keep EXACTLY this character and this render style:
needle-felted wool / plush toy look with soft fuzzy fibers, stylized 3D render,
soft diffuse studio lighting, gentle contact shadow, plain light grey seamless background.
Same proportions (big round head, small body), same orange fur with darker rust stripes and the "M" on the forehead,
cream muzzle, chest, paws and tail tip, large green eyes, small pink nose.
One cat per image, full body, centered, whole cat inside the frame with margin, square 1024x1024.
Confirm and wait for my requests.
```

## Шаг 1. Позы кота (по приоритету)

Шаблон сообщения:
```
Barsik, same character and style as the sheet: [ПОЗА]. Full body, centered, plain light grey background.
```

| файл | [ПОЗА] |
|---|---|
| `cat-sleep.png` | curled up into a tight round ball, fast asleep, eyes closed, tail wrapped around the body, head resting on paws, front view |
| `cat-play.png` | playful play-bow: front paws stretched forward on the ground, rear raised, tail up, huge excited pupils, looking up, front 3/4 view |
| `cat-eat.png` | crouched low, head down as if eating from a bowl on the floor in front of it (do NOT draw the bowl), eyes happily closed, side view facing left |
| `cat-hungry.png` | sitting, looking straight up at the viewer with big pleading eyes, mouth open in a meow, one front paw slightly raised, front view |
| `cat-angry.png` | standing sideways, back arched, fur puffed up, ears flattened back, narrowed eyes, grumpy frown, tail puffed and raised, front 3/4 view |
| `cat-purr.png` | sitting, eyes closed in bliss, head tilted slightly, small happy smile, front view |
| `cat-sleepy.png` | sitting slightly slouched, half-closed drowsy eyes, a big yawn, front view |

Проверяй на каждой картинке: буква «M» на лбу, кремовые лапы и кончик хвоста, зелёные глаза.
Если кот «уплыл», попроси: `match the reference sheet exactly: same face, stripes, colors and proportions`.

## Шаг 2. Предметы

```
Game prop in the same needle-felted wool style and lighting as the sheet: [ПРЕДМЕТ].
Single object, 3/4 view from slightly above, centered, plain light grey background, square 1024x1024.
```

| файл | [ПРЕДМЕТ] |
|---|---|
| `bowl-full.png` | a small cream ceramic cat bowl with a paw print, heaped with brown kibble |
| `bowl-empty.png` | the same cream cat bowl with a paw print, empty |
| `litter-clean.png` | a sage green cat litter box filled with clean beige sand |
| `litter-dirty.png` | the same sage green litter box, sand with a few dark clumps |
| `bed.png` | a round plush cat bed, sage green rim, cream fluffy cushion, empty |

## Шаг 3а. Отделка комнаты: обои, пол, вид за окном

По плану ([docs/PLAN.md](docs/PLAN.md), решение D1) комната становится настоящей 3D-коробкой, поэтому вместо одной
картинки-фона нужны **бесшовные текстуры** и **вид за окном**. Фон одной картинкой (шаг 3 ниже) больше не нужен.

Текстура (обои или пол):
```
Seamless tileable texture, 1024x1024, flat straight-on view with no perspective, no lighting gradient,
no shadows, no objects, edges must match when tiled. Soft felted / plush handmade style, matte, like
needle-felted wool fabric. [ОПИСАНИЕ]
```
| файл | описание |
|---|---|
| `model-src/room/walls-peach.png` | `warm peach wool felt wall with a very subtle pattern of tiny cream paw prints` |
| `model-src/room/floor-terracotta.png` | `warm terracotta wooden planks made of felt, planks run vertically, soft stitched seams between planks` |
| `model-src/room/rug-cream.png` | `one round cream wool rug with a coral border, seen from directly above, on plain light-grey background` (не бесшовная) |

Вид за окном (три картинки, один и тот же вид):
```
View out of a window, 1024x1024, soft felted miniature diorama style: rooftops of a cosy little town with
a few trees, big sky taking the upper two thirds. No window frame, no interior, no text. [ВРЕМЯ]
```
- `model-src/room/view-day.png`: `sunny day, blue sky with a few fluffy wool clouds`
- `model-src/room/view-eve.png`: `sunset, orange and pink sky, warm lights in the windows`
- `model-src/room/view-night.png`: `night, dark blue sky with stars and a crescent moon, lit windows`

## Шаг 3 (устарел). Комната одной картинкой, 1024×1536

Кот, миска, лежанка и лоток теперь настоящие 3D-объекты и стоят на полу. От картинки нужен только фон:
стены, окно, мебель у стены и **пустой пол**, на который будут падать тени. Чтобы кот «стоял» на нарисованном
полу, важны две вещи: граница пола и стены проходит чуть ниже середины кадра, и камера смотрит слегка сверху.

```
Vertical game background, 1024x1536, in the same soft felted / plush miniature style as the cat reference:
a handmade felt-and-wool diorama rendered in 3D, soft studio light, gentle depth of field.
Interior of a small cozy room seen straight on from a low camera, slightly above a kitten's eye level,
tilted down about 10 degrees, no wide-angle distortion, back wall parallel to the picture plane.
COMPOSITION (important): the line where the back wall meets the floor is horizontal and sits at 53% of the
image height from the top. Everything below it is floor: warm terracotta wooden planks running towards the
viewer, with one large round cream rug lying flat in the middle. The floor must be completely EMPTY:
no furniture legs, no objects, no toys, no shadows of objects on the lower 45% of the image.
Back wall (upper half): warm peach plaster, a large arched wooden window right of centre with a flower pot
on the sill, a framed cat silhouette picture and a small shelf with books on the left, a string of warm
fairy lights along the top. Along the wall only: a small sage green dresser at the far left edge,
a floor lamp at the far right edge, a hanging plant in the top-left corner.
Daytime, soft sunlight coming from the left, bright and airy.
NO cat, NO animals, NO people, NO bowl, NO cat bed, NO litter box, NO text.
Keep the top 10% calm (UI goes there).
```
Приложи к запросу картинку кота (любой ракурс из `model-src/`), чтобы стиль совпал.
Сохрани как `art-inbox/room-day.png` и запусти `npm run art`. Этого достаточно: вечер и ночь игра
подкрасит сама. Если хочешь отдельные картинки под время суток, попроси тот же кадр с другим светом:
```
Exactly the same room, same camera and same composition, only change the lighting: [ВАРИАНТ]
```
- `room-eve.png`: `sunset — warm orange light through the window, lamp on, cozy amber glow`
- `room-night.png`: `night — dark blue starry sky with a crescent moon in the window, lamp on, warm pool of light, darker corners`

## Шаг 4. Предметы для 3D (миска, лежанка, лоток, игрушки)

Тот же путь, что и с котом: Codex рисует предмет → Hunyuan3D делает из картинки форму (.glb) → игра красит
форму теми же картинками. На каждый предмет нужны **3 картинки** и **1 модель**.

Общий промпт (подставь описание предмета и ракурс). Приложи картинку кота из `model-src/`, чтобы совпал стиль:
```
One single object, [ОПИСАНИЕ ПРЕДМЕТА], in exactly the same soft felted / plush handmade toy style as the
cat reference: needle-felted wool and plush fabric, soft rounded shapes, slightly oversized and chunky,
visible stitching, matte, no gloss. Sized for a small kitten.
[РАКУРС]
The whole object fully inside the frame with margin on all sides, centred. Plain flat light-grey background
(#BFBFBF), NO floor, NO cast shadow, NO contact shadow, soft even studio light with no strong highlights.
Nothing else in the picture: no cat, no other objects, no text. Square image, 1536x1536.
```

Ракурсы (три запроса на предмет; второй и третий проси как «the same object, same colours and details»):
- **hero** — `Three-quarter view from the front, camera slightly above, natural perspective.` → это идёт в Hunyuan3D
- **front** — `Straight front view at eye level, orthographic, no perspective.`
- **top** — `Straight top-down view from directly above, orthographic, no perspective.`

Предметы и описания:

| файл | описание для промпта |
|---|---|
| `bowl` | `an EMPTY low round pet food bowl, cream felt with a wide coral band around the outside and a small paw print on the band, thick rounded rim` |
| `food` | `a small round heap of dry cat kibble, little brown rounded biscuits of three brown shades, shaped as a low dome that would fill a bowl` |
| `bed` | `a round plush donut cat bed, thick puffy sage-green ring with a stitched seam, flat cream cushion inside, EMPTY` |
| `litter` | `a rectangular cat litter tray with rounded corners, soft teal felt walls with a rolled rim, filled with pale sand-coloured granules, clean and EMPTY` |
| `yarn` | `a ball of chunky purple wool yarn with one short loose end` |
| `mouse` | `a toy mouse for a cat, grey felt body, pink round ears, pink string tail, stitched X eyes` |
| `gift` | `a small gift box, cream felt box with a coral ribbon and a big puffy bow on top` |

Куда класть: `model-src/props/bowl-hero.png`, `bowl-front.png`, `bowl-top.png`, и модель `bowl.glb` — и так для каждого
предмета. Начни с `bowl`, `food`, `bed`, `litter`: они видны всегда. Игрушки и подарок можно позже.

В Hunyuan3D загружай **hero**-картинку. Если есть выбор детализации — бери побольше треугольников, как со вторым котом.

## Шаг 5. Кот: подушечки лап и рот ([спека 10](docs/specs/10-cat-polish.md), этап E)

Кота красят пять картинок-ракурсов, но ни одна не видит лапы снизу. Подошвы сейчас просто кремовые, а это видно,
когда кот лежит на боку, на спине или сидит на руках. Нужна **одна картинка подошвы**: сборка растянет её по каждой
из четырёх подошв, для правых лап — зеркально.

Приложи к запросу `model-src/front.png`, чтобы совпали стиль и цвет лап:
```
The underside of ONE front paw of this plush cat, seen straight from below, orthographic, no perspective:
the sole fills the picture like a footprint. Toes at the TOP of the image, heel at the bottom.
Exactly the same needle-felted wool / plush toy style and the same cream colour as the cat's paws.
Four small round soft-pink toe beans in an arc across the top, one larger soft-pink rounded main pad
below them, short cream fur between and around the pads. Symmetrical left to right.
The outline of the sole is a rounded oval, a little longer than wide (about 6 wide to 7 long).
Soft even studio light from the front, no strong highlights, no dark shading across the sole.
No claws, no leg, no paw from the side, nothing else, no text.
Plain flat light-grey background (#BFBFBF), NO cast shadow, NO contact shadow.
Square image, 1024x1024, the sole centred with margin on all sides.
```

| файл | что проверить |
|---|---|
| `model-src/paw-sole.png` | пальцы сверху, подушка снизу; фон ровный серый без тени; подошва целиком в кадре; цвет шерсти как у лап на `front.png` |

Потом:
```
npm run bake
npm run cat
```
`npm run bake` вырежет подошву из фона (`models/cat/pictures/tex-sole.webp`), `npm run cat` наложит её на лапы.
Посмотреть: `.shots/cat/painted-belly.png` (кот снизу) и `clip-belly-*.png` (кот на спине). Убрать картинку из
`model-src/` — после тех же двух команд подошвы снова станут кремовыми.

**По желанию — образцы рта.** Открытый рот рисует шейдер (горло, язык, клычки). Сейчас цвета и форма подобраны на
глаз. С образцами я подгоню их под стиль кота руками; в сборку эти картинки не идут. Приложи `model-src/front.png`:
```
Close-up of this exact plush cat's head, straight front view at eye level, same needle-felted wool style,
same face, stripes, eye and nose colours. [РОТ]. Soft even studio light, plain light-grey background,
square 1024x1024, the whole head inside the frame.
```

| файл | [РОТ] |
|---|---|
| `model-src/ref/mouth-meow.png` | `meowing: mouth open in a soft rounded "o", pink tongue and dark inside visible, two tiny white upper fangs` |
| `model-src/ref/mouth-yawn.png` | `a huge yawn: mouth stretched wide open, eyes squeezed shut, tongue curled up at the tip, four small fangs` |
| `model-src/ref/mouth-hiss.png` | `hissing: mouth open wide at the corners, upper lip pulled up, fangs showing, ears flattened back` |

## Следующий уровень: живые позы

Когда позы готовы, каждую можно превратить в короткий зацикленный клип (image-to-video: Kling, Runway, Luma):
```
subtle idle loop: gentle breathing, slow blink, tail tip sways, static camera, same background, seamless loop, 3 seconds
```
Игра умеет показывать клипы вместо картинок (`.webm`, для iPhone анимированный `.webp`). Импорт клипов пока ручной, скажи, когда дойдёшь до этого шага.
