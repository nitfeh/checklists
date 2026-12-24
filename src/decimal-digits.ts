const DIGIT = /^\p{Nd}$/u;

/** Whether a character is a decimal digit of any script. */
export function isDigit(character: string): boolean {
  return DIGIT.test(character);
}

/** The ASCII digit for a decimal digit of any script. */
export function convertToAsciiDigit(digit: string): string {
  const code = digit.codePointAt(0) ?? 0;
  let zero = code;
  while (isDigit(String.fromCodePoint(zero - 1))) {
    zero -= 1;
  }
  return String((code - zero) % 10);
}
