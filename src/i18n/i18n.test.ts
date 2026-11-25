// The game speaks Ukrainian and English, and nothing else. These tests keep the two
// dictionaries in step and keep stray texts out of the code.

import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { en } from './en';
import { LANGS, pickLang } from './index';
import { uk } from './uk';

/** Every leaf of a dictionary as "path → text" (functions are called with sample values). */
function leaves(node: unknown, path = ''): Array<[string, string]> {
  if (typeof node === 'string') return [[path, node]];
  if (typeof node === 'function') return [[path, String((node as (...a: unknown[]) => unknown)('Мурзик', 3, 12))]];
  if (Array.isArray(node)) return node.flatMap((v, i) => leaves(v, `${path}[${i}]`));
  if (node && typeof node === 'object') return Object.entries(node).flatMap(([k, v]) => leaves(v, path ? `${path}.${k}` : k));
  throw new Error(`unexpected value at ${path}`);
}

const CYRILLIC = /[Ѐ-ӿ]/;
/** Letters of the Russian alphabet that Ukrainian does not have. */
const RUSSIAN_ONLY = /[ыэъёЫЭЪЁ]/;

describe('dictionaries', () => {
  const U = leaves(uk), E = leaves(en);

  it('have exactly the same keys', () => {
    expect(E.map(([k]) => k)).toEqual(U.map(([k]) => k));
  });

  it('have no empty texts', () => {
    for (const [key, text] of [...U, ...E]) expect(text.trim(), key).not.toBe('');
  });

  it('Ukrainian has no Russian-only letters', () => {
    expect(U.filter(([, text]) => RUSSIAN_ONLY.test(text)).map(([k]) => k)).toEqual([]);
  });

  it('English has no Cyrillic except what it is given (the cat’s name)', () => {
    expect(E.filter(([, text]) => CYRILLIC.test(text.replace(/Мурзик/g, ''))).map(([k]) => k)).toEqual([]);
  });

  it('each language names itself', () => {
    expect(Object.keys(LANGS)).toEqual(['uk', 'en']);
    expect(uk.langName).not.toBe(en.langName);
  });
});

describe('choosing the language', () => {
  it('the player’s choice wins', () => {
    expect(pickLang('en', ['uk-UA'])).toBe('en');
    expect(pickLang('uk', ['en-US'])).toBe('uk');
  });
  it('otherwise the first preferred language the game speaks, and English if none', () => {
    expect(pickLang(null, ['uk-UA', 'en'])).toBe('uk');
    expect(pickLang(null, ['uk'])).toBe('uk');
    expect(pickLang(null, ['en-GB'])).toBe('en');
    expect(pickLang(null, ['ru-RU', 'uk-UA', 'en-US'])).toBe('uk');
    expect(pickLang(null, ['ru-RU', 'en-US', 'uk-UA'])).toBe('en');
    expect(pickLang(null, ['ru-RU'])).toBe('en');
    expect(pickLang(null, ['pl'])).toBe('en');
    expect(pickLang(null, [])).toBe('en');
  });
});

describe('code', () => {
  it('has no Cyrillic text outside src/i18n/ (comments aside)', () => {
    const root = join(__dirname, '..');
    const offenders: string[] = [];
    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        const path = join(dir, name);
        if (statSync(path).isDirectory()) { if (name !== 'i18n') walk(path); continue; }
        if (!/\.ts$/.test(name) || /\.test\.ts$/.test(name)) continue;
        readFileSync(path, 'utf8').split('\n').forEach((line, i) => {
          const code = line.replace(/\/\/.*$/, '').replace(/\/\*.*?\*\//g, '');
          if (/^\s*\*/.test(line)) return;      // inside a block comment
          if (CYRILLIC.test(code)) offenders.push(`${path.slice(root.length + 1)}:${i + 1}`);
        });
      }
    };
    walk(root);
    expect(offenders).toEqual([]);
  });
});
