/** The left-to-right, right-to-left and Arabic letter marks, which show nothing. */
export const directionMarks: ReadonlySet<string> = new Set([
  '\u200E',
  '\u200F',
  '\u061C',
]);

const DIRECTION_CONTROL = /[\u202A-\u202E\u2066-\u2069]/gu;
const NOTHING_SHOWN = /^[\s\p{Default_Ignorable_Code_Point}]*$/u;

/** The embeddings, overrides and isolates in a text, and what ends them, each once. The three direction marks are not among them. */
export function findDirectionControls(text: string): string[] {
  return [...new Set(text.match(DIRECTION_CONTROL))];
}

/** A text with no space at either end. Empty when every character in it is invisible. */
export function trimLine(text: string): string {
  return NOTHING_SHOWN.test(text) ? '' : text.trim();
}
