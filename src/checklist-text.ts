import { findCategoryInTitle } from '@/checklist-category.js';
import {
  type ChecklistProblemSeverity,
  hasChecklistErrors,
} from '@/checklist-problems.js';
import type {
  IdLeftOutLoss,
  MemoryLeftOutLoss,
  OriginLeftOutLoss,
} from '@/export-losses.js';
import {
  type ChecklistFile,
  type ChecklistMetadata,
  checklistFormatVersion,
} from '@/schemas/checklist-file.js';
import {
  type ChecklistGroup,
  checklistCategorySchema,
} from '@/schemas/checklist-group.js';
import { type ChecklistItem, maxIndent } from '@/schemas/checklist-item.js';
import {
  type ChecklistTextOptions,
  defaultMemoryMarker,
} from '@/schemas/checklist-text-options.js';
import type { Checklist } from '@/schemas/checklist.js';

/**
 * Why a line of checklist text could not be read as written.
 * - `unknownMetadataKey`: a `Key: value` line before the first heading whose key is not one of `Name`, `Aircraft`, `Registration`, `Description`, `Manufacturer` and `Copyright`.
 * - `duplicateMetadataKey`: a metadata key given a second time. The first value is kept.
 * - `missingText`: a heading, a metadata key or an item with nothing after its marker.
 * - `unknownCategory`: a `{…}` at the end of a group's title that names no category. The group keeps the category its title names.
 * - `checklistOutsideGroup`: a `##` heading before any `#` heading.
 * - `itemOutsideChecklist`: a line that is neither metadata nor a heading, before any `##` heading of its group.
 * - `headingTooDeep`: a heading of four or more `#`.
 * - `centeredHeading`: a `#` or `##` heading between `->` and `<-`.
 * - `indentTooDeep`: an item indented more than `maxIndent` levels.
 * - `unevenIndent`: an odd number of leading spaces, read as the level below. The only warning: its line is still read.
 */
export type ChecklistTextProblemCode =
  | 'unknownMetadataKey'
  | 'duplicateMetadataKey'
  | 'missingText'
  | 'unknownCategory'
  | 'checklistOutsideGroup'
  | 'itemOutsideChecklist'
  | 'headingTooDeep'
  | 'centeredHeading'
  | 'indentTooDeep'
  | 'unevenIndent';

/** A problem with one line of checklist text. `line` and `column` count from 1. */
export interface ChecklistTextProblem {
  code: ChecklistTextProblemCode;
  severity: ChecklistProblemSeverity;
  line: number;
  column: number;
}

/** Checklist text as read: the file its readable lines make, and a problem for each line that was left out or changed. `hasErrors` is true when a line was left out. */
export interface ParsedChecklistText {
  file: ChecklistFile;
  problems: ChecklistTextProblem[];
  hasErrors: boolean;
}

/** The metadata keys of checklist text, in the order they are written, each with the field it sets. */
const metadataLabels = [
  ['Name', 'name'],
  ['Aircraft', 'makeAndModel'],
  ['Registration', 'registration'],
  ['Description', 'description'],
  ['Manufacturer', 'manufacturer'],
  ['Copyright', 'copyright'],
] as const satisfies readonly (readonly [string, keyof ChecklistMetadata])[];

const metadataFields = new Map<string, keyof ChecklistMetadata>(
  metadataLabels.map(([label, field]) => [label.toLowerCase(), field]),
);

const keywordTypes = new Map<string, 'note' | 'caution' | 'warning'>([
  ['note', 'note'],
  ['caution', 'caution'],
  ['warning', 'warning'],
]);

const HEADING = /^(#+)(?:\s+(.*))?$/u;
const METADATA = /^([A-Za-z][A-Za-z ]*?)\s*:(.*)$/u;
const KEYWORD = /^(note|caution|warning)\s*:(.*)$/iu;
const CATEGORY_TAG = /(?:^|\s)\{([^{}\\]*)\}$/u;
const BLANK_MARK = /^-{3,}$/u;

/** A challenge no longer than this sets where its checklist's leaders end. */
const LEADER_COLUMN_LIMIT = 44;
const MIN_LEADER_DOTS = 4;

/**
 * Reads checklist text. Never throws: a line it cannot read is left out and reported.
 *
 * - Before the first heading, `Name:`, `Aircraft:`, `Registration:`, `Description:`, `Manufacturer:` and `Copyright:` lines are the metadata.
 * - `# title` starts a group. Its category is the one its title names, else normal; `{emergency}`, `{abnormal}` or `{normal}` at the end of the title sets it.
 * - `## title` starts a checklist. `### text` is a title item.
 * - `NOTE:`, `CAUTION:` and `WARNING:`, in any case, start those items. `> ` starts a text item.
 * - Any other line is a challenge. A leader, two or more dots with a space before and a space or the end after, parts it from its response.
 * - The memory marker, `!` unless `options` gives another, starts a memory item: the challenge after it. A marker that ends in a letter or a digit needs a space after it.
 * - An empty line between two items of a checklist is a blank item. `---` is a blank item anywhere.
 * - Two leading spaces, or a tab, are one indent level. `-> … <-` centers a line.
 * - `\` makes the next character literal.
 */
export function parseChecklistText(
  text: string,
  options: ChecklistTextOptions = {},
): ParsedChecklistText {
  const memoryMarker = options.memoryMarker ?? defaultMemoryMarker;
  const metadata: ChecklistMetadata = {};
  const groups: ChecklistGroup[] = [];
  const problems: ChecklistTextProblem[] = [];
  let group: ChecklistGroup | undefined;
  let checklist: Checklist | undefined;
  let isBeforeHeadings = true;
  let pendingBlanks = 0;

  const lines = text.replace(/^\uFEFF/u, '').split(/\r\n|[\n\r\u2028\u2029]/u);
  for (const [index, raw] of lines.entries()) {
    const content = raw.trim();
    if (content === '') {
      pendingBlanks += 1;
      continue;
    }
    const margin = raw.slice(0, raw.length - raw.trimStart().length);
    const column = margin.length + 1;
    const report = (
      code: ChecklistTextProblemCode,
      at = column,
      severity: ChecklistProblemSeverity = 'error',
    ) => {
      problems.push({ code, severity, line: index + 1, column: at });
    };

    const heading = HEADING.exec(content);
    const level = heading?.[1]?.length;
    if (level === 1 || level === 2) {
      const rest = heading?.[2] ?? '';
      const restColumn = column + content.length - rest.length;
      isBeforeHeadings = false;
      pendingBlanks = 0;
      checklist = undefined;
      if (level === 1) {
        group = readGroup(rest, restColumn, report);
        if (group) {
          groups.push(group);
        }
      } else if (!group) {
        report('checklistOutsideGroup');
      } else {
        const title = cleanText(rest);
        if (title === '') {
          report('missingText');
        } else {
          checklist = { title, items: [] };
          group.checklists.push(checklist);
        }
      }
      continue;
    }

    if (isBeforeHeadings) {
      readMetadataLine(content, metadata, report);
      continue;
    }
    if (!checklist) {
      report('itemOutsideChecklist');
      continue;
    }

    const item = readItem(content, column, memoryMarker, report);
    if (!item) {
      continue;
    }
    const indentWidth = margin.length + margin.split('\t').length - 1;
    const indent = Math.floor(indentWidth / 2);
    const isIndentable = item.type !== 'blank' && item.centered === undefined;
    if (isIndentable && indent > maxIndent) {
      report('indentTooDeep', 1);
      continue;
    }
    if (isIndentable && indentWidth % 2 === 1) {
      report('unevenIndent', 1, 'warning');
    }
    if (checklist.items.length > 0) {
      for (let blank = 0; blank < pendingBlanks; blank += 1) {
        checklist.items.push({ type: 'blank' });
      }
    }
    pendingBlanks = 0;
    checklist.items.push(
      item.type !== 'blank' && item.centered === undefined && indent > 0
        ? { ...item, indent }
        : item,
    );
  }

  return {
    file: { formatVersion: checklistFormatVersion, metadata, groups },
    problems,
    hasErrors: hasChecklistErrors(problems),
  };
}

type Report = (code: ChecklistTextProblemCode, at?: number) => void;

function readGroup(
  rest: string,
  restColumn: number,
  report: Report,
): ChecklistGroup | undefined {
  const tag = CATEGORY_TAG.exec(rest);
  const title = cleanText(tag ? rest.slice(0, tag.index) : rest);
  if (title === '') {
    report('missingText');
    return undefined;
  }
  const titleCategory = findCategoryInTitle(title) ?? 'normal';
  if (!tag) {
    return { title, category: titleCategory, checklists: [] };
  }
  const category = checklistCategorySchema.safeParse(
    (tag[1] ?? '').trim().toLowerCase(),
  );
  if (!category.success) {
    report('unknownCategory', restColumn + rest.lastIndexOf('{'));
  }
  return {
    title,
    category: category.success ? category.data : titleCategory,
    checklists: [],
  };
}

function readMetadataLine(
  content: string,
  metadata: ChecklistMetadata,
  report: Report,
): void {
  const match = METADATA.exec(content);
  if (!match) {
    report('itemOutsideChecklist');
    return;
  }
  const field = metadataFields.get((match[1] ?? '').toLowerCase());
  const value = cleanText(match[2] ?? '');
  if (!field) {
    report('unknownMetadataKey');
  } else if (value === '') {
    report('missingText');
  } else if (metadata[field] !== undefined) {
    report('duplicateMetadataKey');
  } else {
    metadata[field] = value;
  }
}

function readItem(
  content: string,
  column: number,
  memoryMarker: string,
  report: Report,
): ChecklistItem | undefined {
  const isCentered =
    content.length >= 4 && content.startsWith('->') && content.endsWith('<-');
  const inner = isCentered ? content.slice(2, -2) : content;
  const body = inner.trim();
  const bodyColumn =
    column + (isCentered ? 2 + inner.length - inner.trimStart().length : 0);
  const layout = isCentered ? { centered: true as const } : {};

  if (body === '') {
    report('missingText');
    return undefined;
  }
  if (BLANK_MARK.test(body)) {
    return { type: 'blank' };
  }
  const afterMarker = findAfterMarker(body, memoryMarker);
  if (afterMarker !== undefined) {
    return readChallenge(
      afterMarker,
      bodyColumn + body.length - afterMarker.length,
      { memory: true as const, ...layout },
      report,
    );
  }

  const readText = (
    type: 'title' | 'text' | 'note' | 'caution' | 'warning',
    rawText: string,
  ): ChecklistItem | undefined => {
    const text = cleanText(rawText);
    if (text === '') {
      report('missingText', bodyColumn);
      return undefined;
    }
    return { type, text, ...layout };
  };

  const heading = HEADING.exec(body);
  if (heading) {
    const level = (heading[1] ?? '').length;
    if (level !== 3) {
      report(level < 3 ? 'centeredHeading' : 'headingTooDeep', bodyColumn);
      return undefined;
    }
    return readText('title', heading[2] ?? '');
  }
  if (body.startsWith('>')) {
    return readText('text', body.slice(1));
  }
  const keyword = KEYWORD.exec(body);
  const keywordType = keywordTypes.get((keyword?.[1] ?? '').toLowerCase());
  if (keywordType) {
    return readText(keywordType, keyword?.[2] ?? '');
  }

  return readChallenge(body, bodyColumn, layout, report);
}

function readChallenge(
  body: string,
  bodyColumn: number,
  flags: { memory?: true; centered?: true },
  report: Report,
): ChecklistItem | undefined {
  const [rawChallenge, rawResponse] = splitAtLeader(body);
  const challenge = cleanText(rawChallenge);
  const response = cleanText(rawResponse ?? '');
  if (challenge === '') {
    report('missingText', bodyColumn);
    return undefined;
  }
  return {
    type: 'challenge',
    challenge,
    ...(response === '' ? {} : { response }),
    ...flags,
  };
}

/** The text after a memory marker at the start of a line, with no space before it. Undefined when the line doesn't start with the marker, or the marker is empty. */
function findAfterMarker(body: string, marker: string): string | undefined {
  if (
    marker === '' ||
    body.slice(0, marker.length).toLowerCase() !== marker.toLowerCase()
  ) {
    return undefined;
  }
  const rest = body.slice(marker.length);
  if (/[\p{L}\p{N}]$/u.test(marker) && rest !== '' && !/^\s/u.test(rest)) {
    return undefined;
  }
  return rest.trimStart();
}

/** Parts a line at its first leader that no `\` escapes. */
function splitAtLeader(body: string): [string, string | undefined] {
  let index = 0;
  while (index < body.length) {
    const character = body[index];
    if (character === '\\') {
      index += 2;
      continue;
    }
    if (character !== '.') {
      index += 1;
      continue;
    }
    let end = index;
    while (body[end] === '.') {
      end += 1;
    }
    if (
      end - index >= 2 &&
      index > 0 &&
      isSpace(body[index - 1]) &&
      (end === body.length || isSpace(body[end]))
    ) {
      return [body.slice(0, index), body.slice(end)];
    }
    index = end;
  }
  return [body, undefined];
}

function isSpace(character: string | undefined): boolean {
  return character !== undefined && /\s/u.test(character);
}

/** Drops each `\` that makes the character after it literal, then the space at either end. */
function cleanText(raw: string): string {
  return raw.replace(/\\(.)/gsu, '$1').trim();
}

/** What checklist text leaves out: ids and origins, which only the JSON holds, and memory items when the marker is empty. */
export type ChecklistTextLoss =
  IdLeftOutLoss | OriginLeftOutLoss | MemoryLeftOutLoss;

/** Checklist text as written, and what it leaves out, in the file's order. */
export interface FormattedChecklistText {
  text: string;
  losses: ChecklistTextLoss[];
}

/** Writes a checklist file as checklist text, with the leaders of each checklist ending in one column. `parseChecklistText` reads it back as the same file, with no problems, given the same options and no losses. */
export function formatChecklistText(
  file: ChecklistFile,
  options: ChecklistTextOptions = {},
): FormattedChecklistText {
  const memoryMarker = options.memoryMarker ?? defaultMemoryMarker;
  const losses: ChecklistTextLoss[] = [];
  if (file.id !== undefined) {
    losses.push({ code: 'idLeftOut' });
  }
  const lines: string[] = [];
  for (const [label, field] of metadataLabels) {
    const value = file.metadata[field];
    if (value !== undefined) {
      lines.push(`${label}: ${escapeText(value)}`);
    }
  }

  file.groups.forEach((group, groupIndex) => {
    if (lines.length > 0) {
      lines.push('');
    }
    lines.push(`# ${formatGroupTitle(group)}`);
    group.checklists.forEach((checklist, checklistIndex) => {
      if (checklistIndex > 0) {
        lines.push('');
      }
      lines.push(
        `## ${escapeText(checklist.title)}`,
        ...formatItems(checklist.items, memoryMarker),
      );
      if (checklist.id !== undefined) {
        losses.push({ code: 'idLeftOut', groupIndex, checklistIndex });
      }
      if (checklist.origin !== undefined) {
        losses.push({ code: 'originLeftOut', groupIndex, checklistIndex });
      }
      if (memoryMarker === '') {
        checklist.items.forEach((item, itemIndex) => {
          if (item.type === 'challenge' && item.memory) {
            losses.push({
              code: 'memoryLeftOut',
              groupIndex,
              checklistIndex,
              itemIndex,
            });
          }
        });
      }
    });
  });

  return {
    text: lines.length === 0 ? '' : `${lines.join('\n')}\n`,
    losses,
  };
}

function formatGroupTitle({ title, category }: ChecklistGroup): string {
  let written = escapeText(title);
  if (CATEGORY_TAG.test(written)) {
    const brace = written.lastIndexOf('{');
    written = `${written.slice(0, brace)}\\${written.slice(brace)}`;
  }
  return (findCategoryInTitle(title) ?? 'normal') === category
    ? written
    : `${written} {${category}}`;
}

function formatItems(
  items: readonly ChecklistItem[],
  memoryMarker: string,
): string[] {
  const leaderColumn = Math.max(
    0,
    ...items
      .flatMap((item) =>
        item.type === 'challenge' &&
        item.response !== undefined &&
        item.centered === undefined
          ? [formatItemStart(item, memoryMarker).length]
          : [],
      )
      .filter((length) => length <= LEADER_COLUMN_LIMIT),
  );

  return items.map((item, index) => {
    if (item.type === 'blank') {
      return index > 0 && index < items.length - 1 ? '' : '---';
    }
    const start = formatItemStart(item, memoryMarker);
    if (item.type !== 'challenge' || item.response === undefined) {
      return item.centered ? `-> ${start} <-` : start;
    }
    const response = escapeText(item.response);
    if (item.centered) {
      return `-> ${start} ${'.'.repeat(MIN_LEADER_DOTS)} ${response} <-`;
    }
    const dots = Math.max(
      MIN_LEADER_DOTS,
      leaderColumn + MIN_LEADER_DOTS - start.length,
    );
    return `${start} ${'.'.repeat(dots)} ${response}`;
  });
}

/** An item's line up to its leader: its indent, its marker and its text or challenge. */
function formatItemStart(
  item: Exclude<ChecklistItem, { type: 'blank' }>,
  memoryMarker: string,
): string {
  const indent = '  '.repeat(item.indent ?? 0);
  switch (item.type) {
    case 'challenge': {
      const marker =
        item.memory && memoryMarker !== '' ? `${memoryMarker} ` : '';
      return `${indent}${marker}${escapeChallenge(item.challenge, memoryMarker)}`;
    }
    case 'title':
      return `${indent}### ${escapeText(item.text)}`;
    case 'text':
      return `${indent}> ${escapeText(item.text)}`;
    case 'note':
    case 'caution':
    case 'warning':
      return `${indent}${item.type.toUpperCase()}: ${escapeText(item.text)}`;
  }
}

function escapeText(text: string): string {
  return text.replaceAll('\\', '\\\\');
}

/** Escapes what would make a challenge read as something else: a leader inside it, and a marker at its start. */
function escapeChallenge(challenge: string, memoryMarker: string): string {
  const escaped = escapeText(challenge).replace(
    /(\s)(\.{2,})(?=\s|$)/gu,
    '$1\\$2',
  );
  return /^(?:#|>|->|-{3,}$|(?:note|caution|warning)\s*:)/iu.test(escaped) ||
    findAfterMarker(escaped, memoryMarker) !== undefined
    ? `\\${escaped}`
    : escaped;
}
