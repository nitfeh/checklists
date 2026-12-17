import { findGroupInTitle } from '@/formats/text-group-title.js';
import type { ChecklistReadProblem } from '@/read-problems.js';
import type { ChecklistGroup } from '@/schemas/checklist-group.js';
import { type ChecklistItem, maxIndent } from '@/schemas/checklist-item.js';
import type { Checklist } from '@/schemas/checklist.js';
import type { ReadOptions } from '@/schemas/format-options.js';

const TITLE = /^\* (\S(?:.*\S)?) \*$/u;
const KEYWORD = /^(note|caution|warning)\s*:\s*(\S.*)$/iu;
/** The first dash with a space after it, and with or without one before. A dash between two numbers is a range, and parts nothing. */
const RESPONSE =
  /^(\S(?:.*?\S)??)(?<![-\u2013\u2014])(?!(?<=\d)\s*[-\u2013\u2014]+\s+\d)\s*[-\u2013\u2014]+\s+(\S.*)$/u;

const keywordTypes = new Map<string, 'note' | 'caution' | 'warning'>([
  ['note', 'note'],
  ['caution', 'caution'],
  ['warning', 'warning'],
]);

/** Decodes a file's lines as UTF-8, or all of them as Windows-1252 when one is not UTF-8. `invalidLine` is the first such line, counted from 1. */
export function decodeLines(bytes: Uint8Array): {
  lines: string[];
  invalidLine: number | undefined;
} {
  const invalidLine = findInvalidUtf8Line(bytes);
  const encoding = invalidLine === undefined ? 'utf-8' : 'windows-1252';
  const text = new TextDecoder(encoding).decode(bytes);
  return { lines: text.split(/\r\n|[\n\r\u2028\u2029]/u), invalidLine };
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
  const content = shown.trim();
  if (content === '') {
    return { type: 'blank' };
  }
  const margin = shown.slice(0, shown.length - shown.trimStart().length);
  const indentWidth = margin.length + margin.split('\t').length - 1;
  const level = Math.floor(indentWidth / 2);
  if (level > maxIndent) {
    problems.push({ code: 'indentTooDeep', severity: 'warning', line });
  } else if (indentWidth % 2 === 1) {
    problems.push({ code: 'unevenIndent', severity: 'warning', line });
  }
  const layout = level > 0 ? { indent: Math.min(level, maxIndent) } : {};

  const title = TITLE.exec(content)?.[1];
  if (title !== undefined) {
    return { type: 'title', text: title, ...layout };
  }
  const [, keyword = '', text = ''] = KEYWORD.exec(content) ?? [];
  const type = keywordTypes.get(keyword.toLowerCase());
  if (type) {
    return { type, text, ...layout };
  }
  const [, challenge, response] = RESPONSE.exec(content) ?? [];
  return challenge !== undefined && response !== undefined
    ? { type: 'challenge', challenge, response, ...layout }
    : { type: 'challenge', challenge: content, ...layout };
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
