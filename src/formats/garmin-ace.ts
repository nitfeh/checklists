import { findCategoryInTitle } from '@/checklist-category.js';
import { hasChecklistErrors } from '@/checklist-problems.js';
import type {
  ExportLoss,
  LongRunDisplay,
  TextLocation,
} from '@/export-losses.js';
import { computeCrc32 } from '@/formats/crc-32.js';
import { findMetadataLosses, fitCharacters } from '@/formats/format-fitting.js';
import type { RenderedFile } from '@/formats/rendered-file.js';
import { decodeLines } from '@/formats/text-reading.js';
import type {
  ChecklistReadProblem,
  ReadChecklistResult,
} from '@/read-problems.js';
import {
  type ChecklistFile,
  type ChecklistMetadata,
  checklistFormatVersion,
} from '@/schemas/checklist-file.js';
import type { ChecklistFormat } from '@/schemas/checklist-format.js';
import type { ChecklistGroup } from '@/schemas/checklist-group.js';
import { type ChecklistItem, maxIndent } from '@/schemas/checklist-item.js';
import type { Checklist } from '@/schemas/checklist.js';
import type { ReadOptions } from '@/schemas/format-options.js';

/** The field each header line holds, in order. */
const headerFields = [
  'name',
  'makeAndModel',
  'registration',
  'manufacturer',
  'copyright',
] as const satisfies readonly (keyof ChecklistMetadata)[];

/** Garmin avionics. `~` is left out of the characters: it parts a challenge from its response. */
export const garminAceFormat: ChecklistFormat = {
  id: 'garminAce',
  destination: 'aircraft',
  extension: '.ace',
  fileName: 'chklist.ace',
  metadataFields: headerFields,
  carriesGroups: true,
  carriesEmptyChecklists: false,
  itemTypes: [
    'challenge',
    'title',
    'text',
    'note',
    'caution',
    'warning',
    'blank',
  ],
  carriesIndent: true,
  carriesCentering: true,
  carriesMemory: false,
  widths: [],
  characters: { excluded: '~', added: '' },
};

const MAGIC = [0xf0, 0xf0, 0xf0, 0xf0];
const REVISION = [0x00, 0x01];
/** The group and the checklist a display opens at, each counted from 0. */
const FIRST_CHECKLIST = [0x00, 0x00];
const LINE_END = [0x0d, 0x0a];
const START_LENGTH =
  MAGIC.length + REVISION.length + FIRST_CHECKLIST.length + LINE_END.length;
/** The line end before `END`, then `END` and its own. */
const END = new TextEncoder().encode('\r\nEND\r\n');

/** The longest run of characters with no space that each display shows. */
const runLimits: readonly (readonly [LongRunDisplay, number])[] = [
  ['g1000', 40],
  ['g3000', 18],
];

type TextItem = Exclude<ChecklistItem, { type: 'blank' | 'challenge' }>;

const textItemMarks = {
  text: 'p',
  note: 'n',
  title: 't',
  warning: 'w',
  caution: 'a',
} as const satisfies Record<TextItem['type'], string>;

const textItemTypes = new Map<string, TextItem['type']>([
  ['p', 'text'],
  ['n', 'note'],
  ['t', 'title'],
  ['w', 'warning'],
  ['a', 'caution'],
]);

const GROUP = /^<0(.*)$/u;
const CHECKLIST = /^\(0(.*)$/u;
const ITEM = /^([crpntwa])([\dcC])(.*)$/u;

/** Lays out a checklist file for Garmin avionics: everything between the file's first ten bytes and its checksum. */
export function renderGarminAceFile(file: ChecklistFile): RenderedFile {
  const losses: ExportLoss[] = findMetadataLosses(file, garminAceFormat);
  const fit = (parts: readonly string[], location: TextLocation) => {
    const fitted = fitCharacters(
      parts,
      garminAceFormat.characters,
      location,
      losses,
    );
    losses.push(...findLongRun(fitted, location));
    return fitted;
  };

  // Garmin's editor calls a file with an empty header line corrupt.
  const header = headerFields.map((field) => {
    const value = file.metadata[field];
    return value === undefined ? ' ' : fit([value], { field }).join('');
  });

  const lines: string[] = [];
  file.groups.forEach((group, groupIndex) => {
    const shown: number[] = [];
    group.checklists.forEach(({ items }, checklistIndex) => {
      if (items.some(({ type }) => type !== 'blank')) {
        shown.push(checklistIndex);
      } else {
        losses.push({
          code: 'emptyChecklistLeftOut',
          groupIndex,
          checklistIndex,
        });
      }
    });
    if (shown.length === 0) {
      losses.push({ code: 'emptyGroupLeftOut', groupIndex });
      return;
    }

    if ((findCategoryInTitle(group.title) ?? 'normal') !== group.category) {
      losses.push({
        code: 'categoryLeftOut',
        groupIndex,
        category: group.category,
        checklistIndexes: shown,
      });
    }
    lines.push(`<0${fit([group.title], { groupIndex }).join('')}`);
    group.checklists.forEach(({ title, items }, checklistIndex) => {
      if (!shown.includes(checklistIndex)) {
        return;
      }
      const location = { groupIndex, checklistIndex };
      lines.push(`(0${fit([title], location).join('')}`);
      items.forEach((item, itemIndex) => {
        if (item.type === 'challenge' && item.memory) {
          losses.push({ code: 'memoryLeftOut', ...location, itemIndex });
        }
        lines.push(
          formatItem(item, (parts) => fit(parts, { ...location, itemIndex })),
        );
      });
      lines.push(')');
    });
    lines.push('>');
  });

  return {
    contents:
      lines.length === 0
        ? ''
        : [...header, ...lines, 'END'].map((line) => `${line}\r\n`).join(''),
    losses,
  };
}

function formatItem(
  item: ChecklistItem,
  fit: (parts: readonly string[]) => string[],
): string {
  if (item.type === 'blank') {
    return '';
  }
  const layout = item.centered ? 'c' : String(item.indent ?? 0);
  if (item.type !== 'challenge') {
    return `${textItemMarks[item.type]}${layout}${fit([item.text]).join('')}`;
  }
  return item.response === undefined
    ? `c${layout}${fit([item.challenge]).join('')}`
    : `r${layout}${fit([item.challenge, item.response]).join('~')}`;
}

/** The longest run of characters with no space in any of the parts, when a display can blank on it. */
function findLongRun(
  parts: readonly string[],
  location: TextLocation,
): ExportLoss[] {
  const length = Math.max(
    ...parts.flatMap((part) => part.split(' ')).map((run) => run.length),
  );
  const displays = runLimits
    .filter(([, limit]) => length > limit)
    .map(([display]) => display);
  return displays.length > 0
    ? [{ code: 'longRun', ...location, length, displays }]
    : [];
}

/** Puts the first ten bytes in front of a laid out file, and its checksum after it. */
export function encodeGarminAce(contents: string): Uint8Array<ArrayBuffer> {
  const body = Uint8Array.from([
    ...MAGIC,
    ...REVISION,
    ...FIRST_CHECKLIST,
    ...LINE_END,
    ...new TextEncoder().encode(contents),
  ]);
  return Uint8Array.from([...body, ...computeChecksum(body)]);
}

/** The complement of the bytes' CRC-32, lowest byte first. */
function computeChecksum(bytes: Uint8Array): number[] {
  const complement = ~computeCrc32(bytes);
  return [0, 8, 16, 24].map((shift) => (complement >>> shift) & 0xff);
}

/** Whether the bytes start as a Garmin avionics checklist file does. */
export function hasGarminAceSignature(bytes: Uint8Array): boolean {
  return hasBytesAt(bytes, MAGIC, 0);
}

/** Reads a Garmin avionics checklist file. Its first ten bytes count as line 1. */
export function readGarminAce(
  bytes: Uint8Array,
  { groupTitles }: ReadOptions,
): ReadChecklistResult {
  const problems: ChecklistReadProblem[] = [];
  const metadata: ChecklistMetadata = {};
  const groups: ChecklistGroup[] = [];
  const buildResult = (): ReadChecklistResult => ({
    file: { formatVersion: checklistFormatVersion, metadata, groups },
    problems,
    hasErrors: hasChecklistErrors(problems),
  });

  if (bytes.length < START_LENGTH || !hasGarminAceSignature(bytes)) {
    problems.push({ code: 'wrongSignature', severity: 'error', line: 1 });
    return buildResult();
  }
  if (!hasBytesAt(bytes, REVISION, MAGIC.length)) {
    problems.push({ code: 'unknownRevision', severity: 'warning', line: 1 });
  }
  if (!hasBytesAt(bytes, FIRST_CHECKLIST, MAGIC.length + REVISION.length)) {
    problems.push({
      code: 'defaultChecklistLeftOut',
      severity: 'warning',
      line: 1,
    });
  }

  const end = findEnd(bytes);
  const { lines } = decodeLines(bytes.subarray(START_LENGTH, end));
  if (end === undefined && lines.at(-1) === '') {
    lines.pop();
  }

  let group: ChecklistGroup | undefined;
  let checklist: Checklist | undefined;
  const startGroup = (title: string, line: number): ChecklistGroup => {
    if (title === '') {
      problems.push({ code: 'missingGroupTitle', severity: 'warning', line });
    }
    const started: ChecklistGroup = {
      title: title || groupTitles.normal,
      category: findCategoryInTitle(title) ?? 'normal',
      checklists: [],
    };
    groups.push(started);
    return started;
  };

  for (const [index, raw] of lines.entries()) {
    const line = index + 2;
    const text = raw.trim();
    const field = headerFields[index];
    if (field) {
      if (text !== '') {
        metadata[field] = text;
      }
      continue;
    }
    if (text === '') {
      checklist?.items.push({ type: 'blank' });
      continue;
    }
    if (text === ')') {
      checklist = undefined;
      continue;
    }
    if (text === '>') {
      checklist = undefined;
      group = undefined;
      continue;
    }

    const groupTitle = GROUP.exec(raw)?.[1]?.trim();
    if (groupTitle !== undefined) {
      checklist = undefined;
      group = startGroup(groupTitle, line);
      continue;
    }
    const title = CHECKLIST.exec(raw)?.[1]?.trim();
    if (title !== undefined) {
      group ??= startGroup('', line);
      checklist = title === '' ? undefined : { title, items: [] };
      if (checklist) {
        group.checklists.push(checklist);
      } else {
        problems.push({ code: 'missingText', severity: 'error', line });
      }
      continue;
    }

    const item = readItem(raw, line, problems);
    if (!item) {
      problems.push({ code: 'unreadableLine', severity: 'error', line });
    } else if (checklist) {
      checklist.items.push(item);
    } else {
      problems.push({ code: 'lineOutsideChecklist', severity: 'error', line });
    }
  }

  const lastLine = lines.length + 1;
  if (end === undefined) {
    problems.push({ code: 'missingEnd', severity: 'error', line: lastLine });
  } else if (!hasValidChecksum(bytes, end + END.length)) {
    problems.push({
      code: 'checksumMismatch',
      severity: 'error',
      line: lastLine + 2,
    });
  }
  return buildResult();
}

function hasBytesAt(
  bytes: Uint8Array,
  expected: ArrayLike<number>,
  offset: number,
): boolean {
  return Array.from(expected).every(
    (byte, index) => bytes[offset + index] === byte,
  );
}

/** Where the last `END` line starts, counting the line end before it. */
function findEnd(bytes: Uint8Array): number | undefined {
  for (
    let offset = bytes.length - END.length;
    offset >= START_LENGTH;
    offset -= 1
  ) {
    if (hasBytesAt(bytes, END, offset)) {
      return offset;
    }
  }
  return undefined;
}

function hasValidChecksum(bytes: Uint8Array, offset: number): boolean {
  const checksum = computeChecksum(bytes.subarray(0, offset));
  return (
    bytes.length === offset + checksum.length &&
    hasBytesAt(bytes, checksum, offset)
  );
}

/** Reads an item's type, its layout and its text. Undefined when the line starts as no item does. */
function readItem(
  raw: string,
  line: number,
  problems: ChecklistReadProblem[],
): ChecklistItem | undefined {
  const [, mark = '', layoutMark = '', whole = ''] = ITEM.exec(raw) ?? [];
  if (mark === '') {
    return undefined;
  }
  const level = Number(layoutMark);
  if (level > maxIndent) {
    problems.push({ code: 'indentTooDeep', severity: 'warning', line });
  }
  const layout = Number.isNaN(level)
    ? { centered: true as const }
    : level > 0
      ? { indent: Math.min(level, maxIndent) }
      : {};

  const separator = mark === 'r' ? whole.indexOf('~') : -1;
  const text = (separator < 0 ? whole : whole.slice(0, separator)).trim();
  const response = separator < 0 ? '' : whole.slice(separator + 1).trim();
  if (text === '') {
    problems.push({ code: 'missingText', severity: 'warning', line });
    return response === ''
      ? { type: 'blank' }
      : { type: 'challenge', challenge: response, ...layout };
  }
  const type = textItemTypes.get(mark);
  if (type) {
    return { type, text, ...layout };
  }
  return {
    type: 'challenge',
    challenge: text,
    ...(response !== '' && { response }),
    ...layout,
  };
}
