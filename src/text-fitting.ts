import { convertToAsciiDigit, isDigit } from '@/decimal-digits.js';

/** A character and what is written for it. */
export interface CharacterReplacement {
  from: string;
  to: string;
}

/** A text with every character in its set, and what was changed to get there, each change once. */
export interface FittedText {
  text: string;
  replacements: CharacterReplacement[];
  /** The characters with no equivalent, written as `?`. */
  lost: string[];
}

const ARABIC_COMMA = '\u060C';
/** What parts thousands in Arabic. */
const THOUSANDS_SEPARATOR = '\u066C';
/** Widens the join between two Arabic letters. */
const TATWEEL = '\u0640';

const commas: ReadonlySet<string> = new Set([
  ',',
  ARABIC_COMMA,
  THOUSANDS_SEPARATOR,
]);

/** The left-to-right, right-to-left and Arabic letter marks, which show nothing. */
const directionMarks: ReadonlySet<string> = new Set([
  '\u200E',
  '\u200F',
  '\u061C',
]);

/** The nearest equivalents that Unicode's compatibility decomposition does not give. */
const nearest = new Map<string, string>([
  ['\t', ' '],
  ['\u2010', '-'], // hyphen
  ['\u2011', '-'], // non-breaking hyphen
  ['\u2012', '-'], // figure dash
  ['\u2013', '-'], // en dash
  ['\u2014', '-'], // em dash
  ['\u2212', '-'], // minus
  ['\u2022', '-'], // bullet
  ['\u2018', "'"], // ‘
  ['\u2019', "'"], // ’
  ['\u201C', '"'], // “
  ['\u201D', '"'], // ”
  ['\u2032', "'"], // prime
  ['\u2033', '"'], // double prime
  ['\u00AB', '"'], // «
  ['\u00BB', '"'], // »
  ['\u2044', '/'], // fraction slash
  ['\u00B0', 'deg'], // °
  ['\u00B1', '+/-'], // ±
  ['\u00B2', '^2'], // ²
  ['\u00B3', '^3'], // ³
  ['\u00B9', '^1'], // ¹
  ['\u00D7', 'x'], // ×
  ['\u00F7', '/'], // ÷
  ['\u2264', '<='], // ≤
  ['\u2265', '>='], // ≥
  ['\u2190', '<-'], // ←
  ['\u2192', '->'], // →
  ['\u00B5', 'u'], // micro
  ['\u03BC', 'u'], // mu
  ['\u00DF', 'ss'], // ß
  ['\u00C6', 'AE'], // Æ
  ['\u00E6', 'ae'], // æ
  ['\u0152', 'OE'], // Œ
  ['\u0153', 'oe'], // œ
  ['\u00D8', 'O'], // Ø
  ['\u00F8', 'o'], // ø
  ['\u1E9E', 'SS'], // ẞ
  ['\u0141', 'L'], // Ł
  ['\u0142', 'l'], // ł
  ['\u0110', 'D'], // Đ
  ['\u0111', 'd'], // đ
  ['\u00D0', 'D'], // Ð
  ['\u00F0', 'd'], // ð
  ['\u00DE', 'TH'], // Þ
  ['\u00FE', 'th'], // þ
  ['\u0126', 'H'], // Ħ
  ['\u0127', 'h'], // ħ
  ['\u0131', 'i'], // ı
  ['\u066B', '.'], // Arabic decimal separator
  [THOUSANDS_SEPARATOR, ','],
  [ARABIC_COMMA, ','],
  ['\u061B', ';'], // Arabic semicolon
  ['\u061F', '?'], // Arabic question mark
  ['\u066A', '%'], // Arabic percent sign
  ['\u06D4', '.'], // Arabic full stop
  [TATWEEL, ''],
  ['|', '/'],
  [',', ';'],
]);

/**
 * Replaces each character `isAllowed` rejects with its nearest equivalent: a letter without its accent, a digit of another script, a dash, quote or sign spelled in ASCII. One with no equivalent becomes `?`, and so does a text with nothing else left. A direction mark is dropped and not reported.
 * A replacement never joins two numbers: "1½" becomes "1 1/2", and between digits a tatweel, or a comma where the set has none, becomes a space.
 */
export function replaceCharacters(
  text: string,
  isAllowed: (character: string) => boolean,
): FittedText {
  const replacements = new Map<string, CharacterReplacement>();
  const lost = new Set<string>();
  const composed = Array.from(text.normalize('NFC'));
  const characters = composed.filter(
    (character) => isAllowed(character) || !directionMarks.has(character),
  );
  let fitted = '';

  characters.forEach((character, index) => {
    if (isAllowed(character)) {
      fitted += character;
      return;
    }
    const followsDigit = /\p{Nd}$/u.test(fitted);
    const precedesDigit = isDigit(characters[index + 1] ?? '');
    const partsNumbers =
      character === TATWEEL || (commas.has(character) && !isAllowed(','));
    let to =
      partsNumbers && followsDigit && precedesDigit
        ? ' '
        : findNearest(character, isAllowed);
    if (to === undefined) {
      lost.add(character);
      fitted += '?';
      return;
    }
    if (!isDigit(character)) {
      if (followsDigit && /^\d/.test(to)) {
        to = ` ${to}`;
      }
      if (precedesDigit && /\d$/.test(to)) {
        to = `${to} `;
      }
    }
    replacements.set(`${character}${to}`, { from: character, to });
    fitted += to;
  });

  if (fitted.trim() === '' && text.trim() !== '') {
    return { text: '?', replacements: [], lost: [...new Set(composed)] };
  }
  return {
    text: fitted.trim(),
    replacements: [...replacements.values()],
    lost: [...lost],
  };
}

function findNearest(
  character: string,
  isAllowed: (character: string) => boolean,
): string | undefined {
  const spelled =
    nearest.get(character) ??
    (isDigit(character)
      ? convertToAsciiDigit(character)
      : character.normalize('NFKD').replace(/[\p{M}\p{Cf}]/gu, ''));
  let result = '';
  for (const part of spelled) {
    if (isAllowed(part)) {
      result += part;
      continue;
    }
    const next = nearest.get(part);
    if (
      part === character ||
      next === undefined ||
      !Array.from(next).every(isAllowed)
    ) {
      return undefined;
    }
    result += next;
  }
  return result;
}

/** Breaks a text at its spaces into lines of at most `width` characters, the first behind `indent` spaces and the others behind `hangingIndent`. A word longer than a line is cut. */
export function wrapLine(
  text: string,
  width: number,
  indent = 0,
  hangingIndent = indent,
): string[] {
  const longest = Math.max(1, width);
  const lines: string[] = [];
  let rest = Array.from(text.trim());
  for (;;) {
    const margin = Math.min(
      lines.length === 0 ? indent : hangingIndent,
      longest - 1,
    );
    const room = longest - margin;
    if (rest.length <= room) {
      lines.push(' '.repeat(margin) + rest.join(''));
      return lines;
    }
    const space = rest.lastIndexOf(' ', room);
    const end = space > 0 ? space : room;
    lines.push(' '.repeat(margin) + rest.slice(0, end).join('').trimEnd());
    rest = Array.from(rest.slice(end).join('').trimStart());
  }
}
