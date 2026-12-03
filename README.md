# Murr: a cat companion (PWA and Telegram Mini App)

A cozy tamagotchi-style game where you look after a ginger cat. Works offline and installs on your phone like an app.

## Running it

```bash
npm install
npm run dev        # http://localhost:5173 (also on your local network, so you can open it on a phone)
npm run build      # production build in dist/ with the service worker
npm run preview    # check the built PWA
```

Useful URL parameters:
- `?speed=60` — speeds up time: 1 real minute = 1 game hour. Handy for watching the meters drop.
- `?debug` — a "Gift" button in settings and the `game`, `cat`, `room`, `sfx` objects in the console.
- `?time=day|eve|night` — force the time of day.
- `?weather=rain|clear` — force the weather.
- `?cat=2d` — a cat made of images instead of the 3D model; `?cat=svg` — a cat drawn in code.

## Mechanics

| Meter | Drops | How to raise it |
|---|---|---|
| Hunger | ~6/h | **Feed**: the cat walks to the bowl and eats |
| Play | ~7/h | **Play**: move the feather; quick swipes near the cat count as pounces |
| Cleanliness | ~3.5/h | **Clean** the litter box (you can see the mess; below 25 it "smells") |
| Sleep | ~5/h while awake | Turn the **light** off: the cat goes to sleep in its bed. Wake it and it gets grumpy |
| Mood | drifts towards the average of the others | petting, play, food |

- **Body language.** You can pet the cat by stroking it with your finger or with a button. Overdo it and
  the **tail starts twitching** first (a warning), then "Scratch!". The threshold depends on hidden **trust**.
- **Trust** grows with good care and drops with neglect and scratches. It shows as hearts in settings.
- **Gifts.** If you've been away for a couple of hours and the cat trusts you, it may bring you something. There's a collection of 12 items.
- **Offline time.** When you open the game, it simulates what happened while you were gone: the cat falls asleep and wakes up on its own.
- There is no death: a neglected cat gets grumpy and loses trust.

## Visuals and sound

- **The cat** is drawn in SVG with depth (gradients, soft shadows, highlights). Its head "turns" to follow your finger: the face layers shift at different speeds.
  A quick tap gets a reaction ("boop"). Cats that trust you sometimes give you a slow blink.
- **The room** follows real time: day, sunset, night. Window light falls on the floor, a lamp and fairy lights come on in the evening,
  and at night you can see stars and the occasional shooting star. It rains about a quarter of the time (changes every 3 hours).
- **Lights off:** the room is moonlit, and if the cat is awake, its eyes glow in the dark.
- **Action effects:** food pours into the bowl, a broom sweeps the litter box, the cat jumps between spots, and pounce streaks on the feather build combos.
- **Sound** is synthesized on the fly (WebAudio, no audio files): meows, purring, crunching kibble, rain. It can be turned off in settings.

## The 3D cat

The cat in the game is a real 3D model. The shape came from a generator (Hunyuan3D, `model-src/barsik-raw.glb`); the rest is assembled
by a Blender script (`npm run cat`, `models/cat/`) and by the game code:

- **Mesh.** Generator defects are fixed at build time: wire-like whiskers, mismatched halves, bumps on the forehead, a clipped chin,
  a stub instead of a tail.
- **Texturing.** Five renders of the cat (front, left, right, back, top) are baked into one texture. Each one paints only what
  its camera sees; anything no camera sees is filled with the surrounding fur. Eyes and eyelids are drawn by a shader on top,
  so they stay sharp, blink, follow your finger and change expression.
- **Whiskers** are real 3D geometry. The source renders should have no whiskers.
- **Skeleton.** Bones are placed from the model's own proportions, and skinning is computed at load time.
- **Animation.** Poses (standing, sitting, lying, eating, play stance, angry) are bone-rotation tables in `src/cat/poses.ts`,
  with smooth blending between them. Breathing, tail, ears, blinking, head tracking and a walk cycle are layered on top.
- **Fur.** Several semi-transparent shell layers give it a fluffy outline.

The source renders live in `model-src/`. After replacing them, prepare the images and rebuild the cat (Blender required):

```bash
npm run bake
npm run cat
```

The dev page `/viewer.html` shows the model from six sides (`?pose=sit`, `?poses` for all poses).
If the model fails to load, the game falls back to the image-based cat.

## Structure

```
src/game.ts    model: needs, sleep, activities, offline simulation, saving (localStorage)
src/cat.ts     SVG cat: 3 poses (sitting / curled up / playful), 8 expressions; support for replacement clips
src/cat3d.ts   3D cat: loading the built model, skeleton, skinning, animation (poses and shader live in src/cat/)
src/cat3dview.ts  canvas with the 3D cat inside the game, mapping moods to poses
src/room.ts    400×620 room (scales to the screen), day/evening/night, bowl, litter box, bed, gift, feather
src/hud.ts     top bar, meters, buttons, toasts, settings, welcome screen, gift card
src/sound.ts   synthesized sounds
src/main.ts    wiring, input (gaze, feather, petting), effects, game loop
```

Hand-drawn art: prompts are in [ART-PROMPTS.md](ART-PROMPTS.md), images go into `art-inbox/`, then `npm run art`. The pipeline is described in detail in [ASSETS.md](ASSETS.md).

## What's next

- Push reminders ("Barsik is hungry") need a small server (Web Push), for example a worker on Vercel or Cloudflare.
- Move the cat to Rive once there's a hand-drawn character.
- Room changes as progression, mini-games, "knocks things off the table", weather outside the window.
