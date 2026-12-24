import { describe, expect, it } from 'vitest';

import {
  directionMarks,
  findDirectionControls,
  trimLine,
} from '@/invisible-characters.js';

describe('trimLine', () => {
  it('drops the space at either end and keeps the rest as it is', () => {
    expect(trimLine('  Fuel \u200F pump\t')).toBe('Fuel \u200F pump');
    expect(trimLine('\u200FON')).toBe('\u200FON');
  });

  it.each([
    ['nothing', ''],
    ['spaces', ' \t\u00A0'],
    ['a left-to-right mark', '\u200E'],
    ['a right-to-left mark', '\u200F'],
    ['an Arabic letter mark', '\u061C'],
    ['marks with spaces among them', ' \u200F \u200E '],
    ['an override and its end', '\u202E\u202C'],
    ['an isolate and its end', '\u2067\u2069'],
    ['a zero-width space', '\u200B'],
    ['a zero-width joiner', '\u200D'],
    ['a soft hyphen', '\u00AD'],
    ['a variation selector', '\uFE0F'],
    ['a Hangul filler', '\u3164'],
  ])('empties a text of %s', (_, text) => {
    expect(trimLine(text)).toBe('');
  });

  it.each(['.', '\u0640', '\u0301', '\u0600', '✈️', '🛩️', '\u200Fا'])(
    'keeps "%s", which shows',
    (text) => {
      expect(trimLine(text)).toBe(text);
    },
  );
});

describe('findDirectionControls', () => {
  it('finds each control once, in the order they come', () => {
    expect(findDirectionControls('\u202EON\u202C \u202EOFF\u202C')).toEqual([
      '\u202E',
      '\u202C',
    ]);
  });

  it('passes over the three marks and other invisible characters', () => {
    expect([...directionMarks]).toEqual(['\u200E', '\u200F', '\u061C']);
    expect(findDirectionControls('\u200E\u200F\u061C\u200B\u200D ON')).toEqual(
      [],
    );
  });
});
