import { Severity } from '@/checklist-problems.js';
import { type KeywordType, splitKeyword } from '@/checklist-words.js';
import { findGroupInTitle } from '@/formats/text-group-title.js';
import { trimLine } from '@/invisible-characters.js';
import { type ChecklistReadProblem, ReadCode } from '@/read-problems.js';
import type { ChecklistGroup } from '@/schemas/checklist-group.js';
import {
  type ChecklistItem,
  ItemType,
  maxIndent,
} from '@/schemas/checklist-item.js';
import type { Checklist } from '@/schemas/checklist.js';
import type { ReadOptions } from '@/schemas/format-options.js';

const TITLE = /^\* (\S(?:.*\S)?) \*$/u;
/** The first dash with a space after it, and with or without one before. A dash between two numbers, in the digits of any script, is a range, and parts nothing. */
const RESPONSE =
  /^(\S(?:.*?\S)??)(?<![-\u2013\u2014])(?!(?<=\p{Nd})\s*[-\u2013\u2014]+\s+\p{Nd})\s*[-\u2013\u2014]+\s+(\S.*)$/u;

/** What parts two lines of text. */
export const LINE_BREAK = /\r\n|[\n\r\u2028\u2029]/u;

/** What Windows-1252 has at 0x80 to 0x9F, where some platforms' decoders give control characters. */
const windows1252Characters = new Map([
  ['\u0080', '€'],
  ['\u0082', '‚'],
  ['\u0083', 'ƒ'],
  ['\u0084', '„'],
  ['\u0085', '…'],
  ['\u0086', '†'],
  ['\u0087', '‡'],
  ['\u0088', 'ˆ'],
  ['\u0089', '‰'],
  ['\u008a', 'Š'],
  ['\u008b', '‹'],
  ['\u008c', 'Œ'],
  ['\u008e', 'Ž'],
  ['\u0091', '‘'],
  ['\u0092', '’'],
  ['\u0093', '“'],
  ['\u0094', '”'],
  ['\u0095', '•'],
  ['\u0096', '–'],
  ['\u0097', '—'],
  ['\u0098', '˜'],
  ['\u0099', '™'],
  ['\u009a', 'š'],
  ['\u009b', '›'],
  ['\u009c', 'œ'],
  ['\u009e', 'ž'],
  ['\u009f', 'Ÿ'],
]);

/** Decodes a file's lines as UTF-8, or all of them as Windows-1252 when one is not UTF-8. `invalidLine` is the first such line, counted from 1. */
export function decodeLines(bytes: Uint8Array): {
  lines: string[];
  invalidLine: number | undefined;
} {
  const invalidLine = findInvalidUtf8Line(bytes);
  const text =
    invalidLine === undefined
      ? new TextDecoder().decode(bytes)
      : decodeWindows1252(bytes);
  return { lines: text.split(LINE_BREAK), invalidLine };
}

function decodeWindows1252(bytes: Uint8Array): string {
  return new TextDecoder('windows-1252')
    .decode(bytes)
    .replace(
      /[\u0080-\u009f]/gu,
      (character) => windows1252Characters.get(character) ?? character,
    );
}

function findInvalidUtf8Line(bytes: Uint8Array): number | undefined {
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let line = 1;
  let start = 0;
  while (start <= bytes.length) {
    const lineFeed = bytes.indexOf(0x0a, start);
    const end = lineFeed === -1 ? bytes.length : lineFeed;
    try {
      decoder.decode(bytes.subarray(start, end));
    } catch {
      return line;
    }
    start = end + 1;
    line += 1;
  }
  return undefined;
}

/** Reads what a display shows on one line as an item: its leading spaces as an indent, a type spelled out as that type, and a dash as what parts a challenge from its response. */
export function readItem(
  shown: string,
  line: number,
  problems: ChecklistReadProblem[],
): ChecklistItem {
  const content = trimLine(shown);
  if (content === '') {
    return { type: ItemType.Blank };
  }
  const margin = shown.slice(0, shown.length - shown.trimStart().length);
  const indentWidth = margin.length + margin.split('\t').length - 1;
  const level = Math.floor(indentWidth / 2);
  if (level > maxIndent) {
    problems.push({
      code: ReadCode.IndentTooDeep,
      severity: Severity.Warning,
      line,
    });
  } else if (indentWidth % 2 === 1) {
    problems.push({
      code: ReadCode.UnevenIndent,
      severity: Severity.Warning,
      line,
    });
  }
  const layout = level > 0 ? { indent: Math.min(level, maxIndent) } : {};

  const title = trimLine(TITLE.exec(content)?.[1] ?? '');
  if (title !== '') {
    return { type: ItemType.Title, text: title, ...layout };
  }
  const keyword = splitKeyword(content);
  if (keyword && keyword.text !== '') {
    return { ...keyword, ...layout };
  }
  const [, challenge = '', response = ''] = RESPONSE.exec(content) ?? [];
  return trimLine(challenge) !== '' && trimLine(response) !== ''
    ? { type: ItemType.Challenge, challenge, response, ...layout }
    : { type: ItemType.Challenge, challenge: content, ...layout };
}

/** Puts checklists that stand in one list into groups, in the order they are in. A category that comes back after another starts a new group. */
export function groupChecklists(
  checklists: readonly Checklist[],
  { groupTitles }: ReadOptions,
): ChecklistGroup[] {
  const groups: ChecklistGroup[] = [];
  for (const { title: whole, items } of checklists) {
    const { groupTitle, category, title } = findGroupInTitle(whole);
    const name = groupTitle ?? groupTitles[category];
    const last = groups.at(-1);
    if (last?.title === name && last.category === category) {
      last.checklists.push({ title, items });
    } else {
      groups.push({ title: name, category, checklists: [{ title, items }] });
    }
  }
  return groups;
}

/** Reads each line of a note as an item. "CAUTION:" or "WARNING:" holds for the lines below it too, down to an empty line or another keyword, so no part of one is read as a mere note. */
export function readNoteBody(body: string): ChecklistItem[] {
  const items: ChecklistItem[] = [];
  let type: KeywordType = ItemType.Note;
  /** A keyword alone on its line, which belongs to the text below it, and the item it is when there is none. */
  let alone: { type: KeywordType; item: ChecklistItem } | undefined;

  for (const line of body.split(LINE_BREAK)) {
    const shown = trimLine(line);
    if (shown === '') {
      type = ItemType.Note;
      continue;
    }
    const keyword = splitKeyword(shown);
    if (alone) {
      if (keyword) {
        items.push(alone.item);
      } else {
        type = alone.type;
      }
      alone = undefined;
    }
    if (keyword?.text === '') {
      alone = { type: keyword.type, item: { type, text: shown } };
      continue;
    }
    type = keyword?.type ?? type;
    items.push({ type, text: keyword?.text ?? shown });
  }
  if (alone) {
    items.push(alone.item);
  }
  return items;
}

/** The lines of a text that are not empty, as one. */
export function joinLines(text: string | null | undefined): string {
  return splitText(text).join(' ');
}

export function hasSeveralLines(text: string | null | undefined): boolean {
  return splitText(text).length > 1;
}

function splitText(text: string | null | undefined): string[] {
  return (text ?? '')
    .split(LINE_BREAK)
    .map(trimLine)
    .filter((line) => line !== '');
}
