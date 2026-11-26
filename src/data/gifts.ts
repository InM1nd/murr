// What the cat can bring. The ids are stored in saves and are forever; the names live in
// i18n (`t.gifts[id]`).

import type { Strings } from '../i18n';

export interface Gift { id: keyof Strings['gifts']; emoji: string }

export const GIFTS: Gift[] = [
  { id: 'mouse', emoji: '🐭' },
  { id: 'sock', emoji: '🧦' },
  { id: 'leaf', emoji: '🍂' },
  { id: 'feather', emoji: '🪶' },
  { id: 'cap', emoji: '🔘' },
  { id: 'ribbon', emoji: '🎀' },
  { id: 'key', emoji: '🗝️' },
  { id: 'flower', emoji: '🌸' },
  { id: 'shell', emoji: '🐚' },
  { id: 'coin', emoji: '🪙' },
  { id: 'yarn', emoji: '🧶' },
  { id: 'fish', emoji: '🐟' },
];
