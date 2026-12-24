/** The marks of Latin and Arabic letters, format characters such as direction marks, and the tatweel. */
const DROPPED =
  /(?=\p{M})[\p{Script=Inherited}\p{Script=Arabic}]|\p{Cf}|\u0640/gu;

const DIGIT = /\p{Nd}/u;

/** Arabic letters written one for the other by habit: alef maksura and Farsi yeh as yeh, teh marbuta as heh, keheh as kaf. */
const habits: ReadonlyMap<string, string> = new Map([
  ['\u0649', '\u064A'],
  ['\u06CC', '\u064A'],
  ['\u0629', '\u0647'],
  ['\u06A9', '\u0643'],
]);

/** The ASCII digit for a decimal digit of any script. */
function findAsciiDigit(digit: string): string {
  const code = digit.codePointAt(0) ?? 0;
  let zero = code;
  while (DIGIT.test(String.fromCodePoint(zero - 1))) {
    zero -= 1;
  }
  return String((code - zero) % 10);
}

/** A key that is the same for two texts that say the same words: whatever their case, their marks, the form of a letter, the kind of digit and the direction marks among them. For matching only. */
export function foldText(text: string): string {
  return Array.from(
    text.normalize('NFKD').toLowerCase().replace(DROPPED, ''),
    (character) =>
      habits.get(character) ??
      (DIGIT.test(character) ? findAsciiDigit(character) : character),
  ).join('');
}
