// Every text the player sees, in English. Same keys as uk.ts — the type makes sure of it.
// Gift names carry their article: they follow "brought you …".

import type { Strings } from './index';

export const en: Strings = {
  langName: 'English',
  defaultName: 'Barsik',

  stat: { satiety: 'Food', fun: 'Play', clean: 'Clean', rest: 'Sleep', mood: 'Mood' },
  act: { feed: 'Feed', play: 'Play', clean: 'Clean', light: 'Light', pet: 'Pet' },
  day: (n) => `day ${n}`,

  settings: {
    title: 'Settings',
    close: 'Close',
    catName: 'Cat’s name',
    trust: 'Trust',
    sound: 'Sound',
    language: 'Language',
    graphics: 'Graphics',
    quality: { auto: 'Auto', low: 'Low', mid: 'Medium', high: 'High' },
    gifts: 'Gifts',
    install: '📲 Install on your phone',
    iosHint: 'On iPhone: Share → Add to Home Screen.',
    debugGift: '🎁 Gift (debug)',
    reset: 'Start over',
    resetConfirm: 'Start over? Progress, trust and gifts will be lost.',
    tip: 'Tip: when the tail starts twitching, it’s time to stop petting 😼',
  },

  intro: {
    title: 'Meet your cat',
    lead: 'Feed him, play, clean the litter box and put him to bed on time. And watch the tail: it tells you when to stop petting.',
    nameLabel: 'What’s his name?',
    ok: 'Take him home 🐾',
    lookingAround: (name) => `${name} is looking around the new home`,
  },

  gift: {
    thanks: 'Thank you! ♥',
    tagNew: (have, total) => `New gift · ${have} / ${total}`,
    tagDup: 'You already have one',
    title: (name, gift) => `${name} brought you ${gift}`,
    subNew: 'Cats only bring gifts to those they trust.',
    subDup: 'He seems to think you need another one.',
    unknown: '???',
  },
  gifts: {
    mouse: 'a toy mouse',
    sock: 'your sock',
    leaf: 'an autumn leaf',
    feather: 'a feather',
    cap: 'a bottle cap',
    ribbon: 'a ribbon',
    key: 'somebody’s key',
    flower: 'a flower from the windowsill',
    shell: 'a seashell',
    coin: 'a coin',
    yarn: 'a ball of yarn',
    fish: 'a fish (?!)',
  },

  toast: {
    away: (hours) => `You were away for ${hours < 24 ? `${Math.round(hours)} h` : `${Math.round(hours / 24)} d`}.`,
    missed: (name) => `${name} missed you.`,
    asleepFood: (name) => `${name} is asleep. Food can wait.`,
    full: (name) => `${name} is full and turns away.`,
    litterClean: 'The litter box is already clean ✨',
    notSleepy: (name) => `${name} isn’t sleepy — his eyes glow in the dark.`,
    wokeUp: (name) => `${name} woke up and is not pleased.`,
    asleep: (name) => `${name} is asleep.`,
    sleepingShh: (name) => `${name} is fast asleep. Shh…`,
    tooTired: (name) => `${name} is too tired to play.`,
    feedFirst: 'Feed him first — nobody plays on an empty stomach.',
    playedEnough: (name) => `${name} has played enough!`,
    holdCross: (name) => `${name} is cross — no cuddles right now.`,
    holdTrust: (name) => `${name} doesn't trust you enough to be picked up yet.`,
  },

  touch: { pet: 'Pet', play: 'Play', hold: 'Hold', letGo: 'Let go' },

  status: {
    sleep: 'sleeping',
    eat: 'munching away',
    held: 'in your arms',
    purr: 'purring',
    angry: 'cross',
    litter: 'unhappy about the litter box',
    grumpy: 'in a mood',
    hungry: 'hungry',
    hunting: 'hunting the feather',
    wantsPlay: 'wants to play',
    sleepy: 'nodding off',
    twitchy: 'tail is twitching…',
    happy: 'happy with life',
    calm: 'calm',
  },

  say: {
    meow: 'Meow!',
    meows: ['Meow!', 'Mrr?', 'Mew!', 'Purr'],
    yum: 'Yum!',
    hiss: 'Hss!',
    hissSoft: 'Hss…',
    litterYuck: 'Yuck, the litter!',
    letsPlay: 'Play?',
    yawn: '*yawns*',
    scratch: 'Scratch!',
    plusPlay: '+play',
  },
};
