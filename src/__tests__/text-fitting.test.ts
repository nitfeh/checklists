import { describe, expect, it } from 'vitest';

import { replaceCharacters, wrapLine } from '@/checklists.js';

const isAscii = (character: string) => /^[ -~]$/.test(character);

describe('replaceCharacters', () => {
  it('leaves text in the set alone', () => {
    expect(replaceCharacters('Flaps, 10 deg', isAscii)).toEqual({
      text: 'Flaps, 10 deg',
      replacements: [],
      lost: [],
    });
  });

  it.each([
    ['Trim – élevé', 'Trim - eleve'],
    ['élévé', 'eleve'],
    ['“CLEAR”', '"CLEAR"'],
    ['Wait…', 'Wait...'],
    ['Flaps 10°', 'Flaps 10deg'],
    ['Speed ≥ 60', 'Speed >= 60'],
    ['٣٠ ٤', '30 4'],
    ['۳۰', '30'],
    ['३०', '30'],
    ['٢٫٥', '2.5'],
    ['٣٬٠٠٠', '3,000'],
    ['ON، OFF', 'ON, OFF'],
    ['A؛ B', 'A; B'],
    ['SET؟', 'SET?'],
    ['50٪', '50%'],
    ['SET۔', 'SET.'],
    ['Oـــn', 'On'],
    ['Wyłącz ŁĄCZ', 'Wylacz LACZ'],
    ['đ Đ ð Ð', 'd D d D'],
    ['þ Þ', 'th TH'],
    ['kapı', 'kapi'],
    ['ħ Ħ', 'h H'],
    ['ẞ', 'SS'],
  ])('spells %s as %s', (text, expected) => {
    expect(replaceCharacters(text, isAscii).text).toBe(expected);
  });

  it.each([
    ['1½ turns', '1 1/2 turns'],
    ['½ full', '1/2 full'],
    ['10² kg', '10^2 kg'],
    ['2½3', '2 1/2 3'],
    ['٢½٣', '2 1/2 3'],
    ['٢²', '2^2'],
  ])('joins no numbers in %s', (text, expected) => {
    expect(replaceCharacters(text, isAscii).text).toBe(expected);
  });

  it.each([
    ['10ـ20', '10 20'],
    ['١٠ـــ٢٠', '10 20'],
    ['3،000', '3,000'],
  ])('keeps the numbers apart in %s', (text, expected) => {
    expect(replaceCharacters(text, isAscii).text).toBe(expected);
  });

  it.each(['\u200E', '\u200F', '\u061C'])(
    'drops the direction mark %j and reports nothing',
    (mark) => {
      expect(
        replaceCharacters(`${mark}SET ${mark}3${mark}0${mark}`, isAscii),
      ).toEqual({ text: 'SET 30', replacements: [], lost: [] });
    },
  );

  it('keeps a direction mark the set has', () => {
    const isAllowed = (character: string) =>
      isAscii(character) || character === '\u200F';
    expect(replaceCharacters('\u200FSET', isAllowed).text).toBe('\u200FSET');
  });

  it('reports a direction override it drops, even at the start', () => {
    expect(replaceCharacters('\u202EON', isAscii)).toEqual({
      text: 'ON',
      replacements: [{ from: '\u202E', to: '' }],
      lost: [],
    });
  });

  it('joins no numbers when the set has the digits of another script', () => {
    const isAllowed = (character: string) =>
      isAscii(character) || /[٠-٩]/u.test(character);
    expect(replaceCharacters('٢½ ½٣', isAllowed).text).toBe('٢ 1/2 1/2 ٣');
  });

  it('replaces an excluded comma by what it stands between', () => {
    const isAllowed = (character: string) =>
      isAscii(character) && character !== ',';
    expect(replaceCharacters('Below 3,000, lights, belts', isAllowed)).toEqual({
      text: 'Below 3 000; lights; belts',
      replacements: [
        { from: ',', to: ' ' },
        { from: ',', to: ';' },
      ],
      lost: [],
    });
    expect(replaceCharacters('٣٬٠٠٠', isAllowed)).toEqual({
      text: '3 000',
      replacements: [
        { from: '٣', to: '3' },
        { from: '٬', to: ' ' },
        { from: '٠', to: '0' },
      ],
      lost: [],
    });
    expect(replaceCharacters('Below 3،000، lights', isAllowed).text).toBe(
      'Below 3 000; lights',
    );
    expect(replaceCharacters('Belts， lights', isAllowed).text).toBe(
      'Belts; lights',
    );
  });

  it('writes ? for a character with no equivalent and lists each once', () => {
    expect(replaceCharacters('خليط RICH خ', isAscii)).toEqual({
      text: '???? RICH ?',
      replacements: [],
      lost: ['خ', 'ل', 'ي', 'ط'],
    });
    expect(replaceCharacters('✈️', isAscii).text).toBe('?');
  });

  it('never empties a text that shows something', () => {
    expect(replaceCharacters('́', isAscii).text).toBe('?');
    expect(replaceCharacters('ــــ', isAscii).text).toBe('?');
  });

  it('returns an empty text for one with nothing to show', () => {
    for (const text of ['', ' ', '\u200F', '\u200F\u202E', '\u200B']) {
      const { text: fitted, lost } = replaceCharacters(text, isAscii);
      expect(fitted).toBe('');
      expect(lost).toEqual([]);
    }
  });
});

describe('wrapLine', () => {
  it('keeps a text that fits whole', () => {
    expect(wrapLine('1234567890', 10)).toEqual(['1234567890']);
  });

  it('breaks at the last space that fits', () => {
    expect(wrapLine('12345 7890 bc', 10)).toEqual(['12345 7890', 'bc']);
    expect(wrapLine('12345 78901 bc', 10)).toEqual(['12345', '78901 bc']);
  });

  it('cuts a word longer than the line', () => {
    expect(wrapLine('1234567890ab', 10)).toEqual(['1234567890', 'ab']);
  });

  it('counts the indents in the width', () => {
    expect(wrapLine('aaa bbb ccc ddd', 9, 2, 4)).toEqual([
      '  aaa bbb',
      '    ccc',
      '    ddd',
    ]);
  });

  it('gives way on the indent when the width leaves no room', () => {
    expect(wrapLine('abc', 1, 4)).toEqual(['a', 'b', 'c']);
    expect(wrapLine('', 10)).toEqual(['']);
  });
});
