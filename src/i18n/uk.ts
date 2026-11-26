// Every text the player sees, in Ukrainian. This file defines the set of keys;
// en.ts must have exactly the same ones (checked by the compiler and by a test).
// Texts with something to insert are functions. Gift names are in the accusative:
// they follow "приніс тобі …".

export const uk = {
  langName: 'Українська',
  defaultName: 'Барсик',

  stat: { satiety: 'Ситість', fun: 'Гра', clean: 'Чистота', rest: 'Сон', mood: 'Настрій' },
  act: { feed: 'Годувати', play: 'Гратися', clean: 'Прибрати', light: 'Світло', pet: 'Гладити' },
  day: (n: number) => `день ${n}`,

  settings: {
    title: 'Налаштування',
    close: 'Закрити',
    catName: 'Ім’я кота',
    trust: 'Довіра',
    sound: 'Звук',
    language: 'Мова',
    graphics: 'Графіка',
    quality: { auto: 'Авто', low: 'Низька', mid: 'Середня', high: 'Висока' },
    gifts: 'Подарунки',
    install: '📲 Встановити на телефон',
    iosHint: 'На iPhone: «Поділитися» → «На початковий екран».',
    debugGift: '🎁 Подарунок (debug)',
    reset: 'Почати спочатку',
    resetConfirm: 'Почати спочатку? Прогрес, довіра й подарунки зникнуть.',
    tip: 'Порада: якщо хвіст почав смикатися, краще припинити гладити 😼',
  },

  intro: {
    title: 'Знайомся, це твій кіт',
    lead: 'Годуй його, грайся, прибирай лоток і вчасно вкладай спати. І стеж за хвостом: він підкаже, коли досить гладити.',
    nameLabel: 'Як його звати?',
    ok: 'Забрати додому 🐾',
    lookingAround: (name: string) => `${name} роззирається в новому домі`,
  },

  gift: {
    thanks: 'Дякую! ♥',
    tagNew: (have: number, total: number) => `Новий подарунок · ${have} / ${total}`,
    tagDup: 'Такий уже є',
    title: (name: string, gift: string) => `${name} приніс тобі ${gift}`,
    subNew: 'Коти дарують подарунки лише тим, кому довіряють.',
    subDup: 'Мабуть, він вважає, що тобі потрібен ще один.',
    unknown: '???',
  },
  gifts: {
    mouse: 'іграшкову мишку',
    sock: 'твою шкарпетку',
    leaf: 'осінній листочок',
    feather: 'пір’їнку',
    cap: 'кришечку від пляшки',
    ribbon: 'стрічку',
    key: 'чийсь ключ',
    flower: 'квітку з підвіконня',
    shell: 'мушлю',
    coin: 'монетку',
    yarn: 'клубок ниток',
    fish: 'рибку (?!)',
  },

  toast: {
    away: (hours: number) => `Тебе не було ${hours < 24 ? `${Math.round(hours)} год` : `${Math.round(hours / 24)} дн`}.`,
    missed: (name: string) => `${name} скучив.`,
    asleepFood: (name: string) => `${name} спить. Їжа зачекає.`,
    full: (name: string) => `${name} ситий і відвертається.`,
    litterClean: 'Лоток і так чистий ✨',
    notSleepy: (name: string) => `${name} не хоче спати — очі світяться в темряві.`,
    wokeUp: (name: string) => `${name} прокинувся й незадоволений.`,
    asleep: (name: string) => `${name} спить.`,
    sleepingShh: (name: string) => `${name} солодко спить. Тссс…`,
    tooTired: (name: string) => `${name} надто втомився для ігор.`,
    feedFirst: 'Спершу нагодуй — на голодний шлунок не грається.',
    playedEnough: (name: string) => `${name} награвся!`,
    holdCross: (name: string) => `${name} сердиться — зараз не до обіймів.`,
    holdTrust: (name: string) => `${name} ще не настільки тобі довіряє, щоб іти на ручки.`,
    bowlFull: 'Миска й так повна.',
    eatLater: (name: string) => `${name} поки ситий — поїсть пізніше.`,
    notTired: (name: string) => `${name} ще не хоче спати.`,
  },

  /** The bubbles over the cat after a tap, and leaving the "in arms" close-up. */
  touch: { pet: 'Гладити', play: 'Гратися', hold: 'На ручки', letGo: 'Відпустити' },

  /** The short phrase after the cat's name in the top bar. */
  status: {
    sleep: 'спить',
    eat: 'наминає корм',
    held: 'на ручках',
    purr: 'муркоче',
    angry: 'сердиться',
    litter: 'незадоволений лотком',
    grumpy: 'не в гуморі',
    hungry: 'хоче їсти',
    hunting: 'полює на пір’їнку',
    wantsPlay: 'хоче гратися',
    sleepy: 'клює носом',
    twitchy: 'хвіст смикається…',
    happy: 'задоволений життям',
    calm: 'спокійний',
  },

  /** What the cat "says" in the bubble over its head, and words that pop up in the room. */
  say: {
    meow: 'Мяу!',
    meows: ['Мяу!', 'Мрр?', 'Мя!', 'Мур'],
    yum: 'Ням!',
    hiss: 'Ффф!',
    hissSoft: 'Ффф…',
    litterYuck: 'Фу, лоток!',
    letsPlay: 'Пограємо?',
    yawn: '*позіхає*',
    scratch: 'Дряп!',
    plusPlay: '+гра',
    ignores: '*не зважає*',
  },
};
