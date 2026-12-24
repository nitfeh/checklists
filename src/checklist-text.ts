import { findCategoryInTitle } from '@/checklist-category.js';
import { findChecklistLanguage } from '@/checklist-language.js';
import { Severity, hasChecklistErrors } from '@/checklist-problems.js';
import {
  type KeywordType,
  categoryTags,
  findCategoryInTag,
  findMetadataField,
  metadataWords,
  spellKeyword,
  splitKeyword,
} from '@/checklist-words.js';
import {
  type IdLeftOutLoss,
  LossCode,
  type MemoryLeftOutLoss,
  type OriginLeftOutLoss,
} from '@/export-losses.js';
import {
  countColumns,
  directionMarks,
  trimLine,
} from '@/invisible-characters.js';
import {
  type ChecklistFile,
  type ChecklistMetadata,
  checklistFormatVersion,
} from '@/schemas/checklist-file.js';
import { Category, type ChecklistGroup } from '@/schemas/checklist-group.js';
import {
  type ChecklistItem,
  ItemType,
  maxIndent,
} from '@/schemas/checklist-item.js';
import {
  type ChecklistTextOptions,
  defaultMemoryMarker,
} from '@/schemas/checklist-text-options.js';
import type { Checklist } from '@/schemas/checklist.js';
import type { Language } from '@/schemas/language.js';

/** Why a line of checklist text could not be read as written. */
export enum TextCode {
  /** A `Key: value` line before the first heading whose key is not one of `Name`, `Aircraft`, `Registration`, `Description`, `Manufacturer` and `Copyright`, or its Arabic. */
  UnknownMetadataKey = 'unknownMetadataKey',
  /** A metadata key given a second time. The first value is kept. */
  DuplicateMetadataKey = 'duplicateMetadataKey',
  /** A heading, a metadata key or an item with nothing after its marker. */
  MissingText = 'missingText',
  /** A `{…}` at the end of a group's title that names no category. The group keeps the category its title names. */
  UnknownCategory = 'unknownCategory',
  /** A `##` heading before any `#` heading. */
  ChecklistOutsideGroup = 'checklistOutsideGroup',
  /** A line that is neither metadata nor a heading, before any `##` heading of its group. */
  ItemOutsideChecklist = 'itemOutsideChecklist',
  /** A heading of four or more `#`. */
  HeadingTooDeep = 'headingTooDeep',
  /** A `#` or `##` heading between `->` and `<-`. */
  CenteredHeading = 'centeredHeading',
  /** An item indented more than `maxIndent` levels. */
  IndentTooDeep = 'indentTooDeep',
  /** An odd number of leading spaces, read as the level below. The only warning: its line is still read. */
  UnevenIndent = 'unevenIndent',
}

/** A problem with one line of checklist text. `line` and `column` count from 1. */
export interface ChecklistTextProblem {
  code: TextCode;
  severity: Severity;
  line: number;
  column: number;
}

/** Checklist text as read: the file its readable lines make, and a problem for each line that was left out or changed. `hasErrors` is true when a line was left out. */
export interface ParsedChecklistText {
  file: ChecklistFile;
  problems: ChecklistTextProblem[];
  hasErrors: boolean;
}

const HEADING = /^(#+)(?:\s+(.*))?$/u;
const METADATA = /^([\p{L}\p{M}\p{Cf} ]+?)\s*:(.*)$/u;

const MARKS = [...directionMarks].join('');
/** Space and direction marks, which may stand before a marker that opens a line and after one that closes it. */
const MARGIN = `[\\s${MARKS}]*`;
const LEADING_MARGIN = new RegExp(`^${MARGIN}`, 'u');
const CATEGORY_TAG = new RegExp(`(?:^|\\s)\\{([^{}\\\\]*)\\}${MARGIN}$`, 'u');
const CENTERED = new RegExp(`^->(.*)<-${MARGIN}$`, 'u');
const BLANK_MARK = new RegExp(`^-{3,}${MARGIN}$`, 'u');
/** Two or more dots, with direction marks among them, up to a space or the end. */
const LEADER_DOTS = `\\.[${MARKS}]*\\.[.${MARKS}]*(?=\\s|$)`;
const LEADER = new RegExp(`^[${MARKS}]*${LEADER_DOTS}`, 'u');
const LEADER_IN_TEXT = new RegExp(`(\\s[${MARKS}]*)(${LEADER_DOTS})`, 'gu');

/** A challenge of no more columns than this sets where its checklist's leaders end. */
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
 * - Direction marks before a marker that opens a line, or after `<-`, `---` or a tag, or beside or between the dots of a leader, are passed over. Any other is part of the text, and a text of only invisible characters is empty.
 *
 * The metadata keys, the keywords and the categories are read in English and in Arabic.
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
    const shown = dropMarksBeforeMarker(raw, memoryMarker);
    const content = trimLine(shown);
    if (content === '') {
      pendingBlanks += 1;
      continue;
    }
    const margin = shown.slice(0, shown.length - shown.trimStart().length);
    const column = raw.length - shown.length + margin.length + 1;
    const report = (
      code: TextCode,
      at = column,
      severity: Severity = Severity.Error,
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
        report(TextCode.ChecklistOutsideGroup);
      } else {
        const title = cleanText(rest);
        if (title === '') {
          report(TextCode.MissingText);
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
      report(TextCode.ItemOutsideChecklist);
      continue;
    }

    const item = readItem(content, column, memoryMarker, report);
    if (!item) {
      continue;
    }
    const indentWidth = margin.length + margin.split('\t').length - 1;
    const indent = Math.floor(indentWidth / 2);
    const isIndentable =
      item.type !== ItemType.Blank && item.centered === undefined;
    if (isIndentable && indent > maxIndent) {
      report(TextCode.IndentTooDeep, 1);
      continue;
    }
    if (isIndentable && indentWidth % 2 === 1) {
      report(TextCode.UnevenIndent, 1, Severity.Warning);
    }
    if (checklist.items.length > 0) {
      for (let blank = 0; blank < pendingBlanks; blank += 1) {
        checklist.items.push({ type: ItemType.Blank });
      }
    }
    pendingBlanks = 0;
    checklist.items.push(
      item.type !== ItemType.Blank && item.centered === undefined && indent > 0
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

type Report = (code: TextCode, at?: number) => void;

function readGroup(
  rest: string,
  restColumn: number,
  report: Report,
): ChecklistGroup | undefined {
  const tag = CATEGORY_TAG.exec(rest);
  const title = cleanText(tag ? rest.slice(0, tag.index) : rest);
  if (title === '') {
    report(TextCode.MissingText);
    return undefined;
  }
  const titleCategory = findCategoryInTitle(title) ?? Category.Normal;
  if (!tag) {
    return { title, category: titleCategory, checklists: [] };
  }
  const category = findCategoryInTag(tag[1] ?? '');
  if (!category) {
    report(TextCode.UnknownCategory, restColumn + rest.lastIndexOf('{'));
  }
  return {
    title,
    category: category ?? titleCategory,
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
    report(TextCode.ItemOutsideChecklist);
    return;
  }
  const field = findMetadataField(match[1] ?? '');
  const value = cleanText(match[2] ?? '');
  if (!field) {
    report(TextCode.UnknownMetadataKey);
  } else if (value === '') {
    report(TextCode.MissingText);
  } else if (metadata[field] !== undefined) {
    report(TextCode.DuplicateMetadataKey);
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
  const inner = CENTERED.exec(content)?.[1];
  const shown = dropMarksBeforeMarker(inner ?? content, memoryMarker);
  const body = trimLine(shown);
  const bodyColumn =
    inner === undefined
      ? column
      : column + '->'.length + inner.length - shown.trimStart().length;
  const layout = inner === undefined ? {} : { centered: true as const };

  if (body === '') {
    report(TextCode.MissingText);
    return undefined;
  }
  if (BLANK_MARK.test(body)) {
    return { type: ItemType.Blank };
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
    type: ItemType.Title | ItemType.Text | KeywordType,
    rawText: string,
  ): ChecklistItem | undefined => {
    const text = cleanText(rawText);
    if (text === '') {
      report(TextCode.MissingText, bodyColumn);
      return undefined;
    }
    return { type, text, ...layout };
  };

  const heading = HEADING.exec(body);
  if (heading) {
    const level = (heading[1] ?? '').length;
    if (level !== 3) {
      report(
        level < 3 ? TextCode.CenteredHeading : TextCode.HeadingTooDeep,
        bodyColumn,
      );
      return undefined;
    }
    return readText(ItemType.Title, heading[2] ?? '');
  }
  if (body.startsWith('>')) {
    return readText(ItemType.Text, body.slice(1));
  }
  const keyword = splitKeyword(body);
  if (keyword) {
    return readText(keyword.type, keyword.text);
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
    report(TextCode.MissingText, bodyColumn);
    return undefined;
  }
  return {
    type: ItemType.Challenge,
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

/** A line without the direction marks in front of its marker. Marks with no marker after them are part of the text and stay. */
function dropMarksBeforeMarker(line: string, memoryMarker: string): string {
  const [margin = ''] = LEADING_MARGIN.exec(line) ?? [];
  const rest = line.slice(margin.length);
  const hasMarker =
    HEADING.test(rest) ||
    rest.startsWith('>') ||
    CENTERED.test(rest) ||
    BLANK_MARK.test(rest) ||
    splitKeyword(rest) !== undefined ||
    findAfterMarker(rest, memoryMarker) !== undefined;
  return hasMarker ? margin.replace(/\S/gu, '') + rest : line;
}

/** Parts a line at its first leader that no `\` escapes. The direction marks beside the dots go with them. */
function splitAtLeader(body: string): [string, string | undefined] {
  let index = 0;
  while (index < body.length) {
    if (body[index] === '\\') {
      index += 2;
      continue;
    }
    if (isSpace(body[index - 1])) {
      const [leader] = LEADER.exec(body.slice(index)) ?? [];
      if (leader !== undefined) {
        return [body.slice(0, index), body.slice(index + leader.length)];
      }
    }
    index += 1;
  }
  return [body, undefined];
}

function isSpace(character: string | undefined): boolean {
  return character !== undefined && /\s/u.test(character);
}

/** Drops each `\` that makes the character after it literal, then the space at either end. Empty when nothing in it shows. */
function cleanText(raw: string): string {
  return trimLine(raw.replace(/\\(.)/gsu, '$1'));
}

/** What checklist text leaves out: ids and origins, which only the JSON holds, and memory items when the marker is empty. */
export type ChecklistTextLoss =
  IdLeftOutLoss | OriginLeftOutLoss | MemoryLeftOutLoss;

/** Checklist text as written, and what it leaves out, in the file's order. */
export interface FormattedChecklistText {
  text: string;
  losses: ChecklistTextLoss[];
}

/** Writes a checklist file as checklist text, its keys, keywords and tags in one language and the leaders of each checklist ending in one column. `parseChecklistText` reads it back as the same file, with no problems, given the same options and no losses. */
export function formatChecklistText(
  file: ChecklistFile,
  options: ChecklistTextOptions = {},
): FormattedChecklistText {
  const memoryMarker = options.memoryMarker ?? defaultMemoryMarker;
  const language = options.language ?? findChecklistLanguage(file);
  const losses: ChecklistTextLoss[] = [];
  if (file.id !== undefined) {
    losses.push({ code: LossCode.IdLeftOut });
  }
  const lines: string[] = [];
  for (const field of Object.keys(
    metadataWords,
  ) as (keyof ChecklistMetadata)[]) {
    const value = file.metadata[field];
    if (value !== undefined) {
      lines.push(`${metadataWords[field][language][0]}: ${escapeText(value)}`);
    }
  }

  file.groups.forEach((group, groupIndex) => {
    if (lines.length > 0) {
      lines.push('');
    }
    lines.push(`# ${formatGroupTitle(group, language)}`);
    group.checklists.forEach((checklist, checklistIndex) => {
      if (checklistIndex > 0) {
        lines.push('');
      }
      lines.push(
        `## ${escapeText(checklist.title)}`,
        ...formatItems(checklist.items, memoryMarker, language),
      );
      if (checklist.id !== undefined) {
        losses.push({ code: LossCode.IdLeftOut, groupIndex, checklistIndex });
      }
      if (checklist.origin !== undefined) {
        losses.push({
          code: LossCode.OriginLeftOut,
          groupIndex,
          checklistIndex,
        });
      }
      if (memoryMarker === '') {
        checklist.items.forEach((item, itemIndex) => {
          if (item.type === ItemType.Challenge && item.memory) {
            losses.push({
              code: LossCode.MemoryLeftOut,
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

function formatGroupTitle(
  { title, category }: ChecklistGroup,
  language: Language,
): string {
  let written = escapeText(title);
  if (CATEGORY_TAG.test(written)) {
    const brace = written.lastIndexOf('{');
    written = `${written.slice(0, brace)}\\${written.slice(brace)}`;
  }
  return (findCategoryInTitle(title) ?? Category.Normal) === category
    ? written
    : `${written} {${categoryTags[category][language]}}`;
}

function formatItems(
  items: readonly ChecklistItem[],
  memoryMarker: string,
  language: Language,
): string[] {
  const leaderColumn = Math.max(
    0,
    ...items
      .flatMap((item) =>
        item.type === ItemType.Challenge &&
        item.response !== undefined &&
        item.centered === undefined
          ? [countColumns(formatItemStart(item, memoryMarker, language))]
          : [],
      )
      .filter((columns) => columns <= LEADER_COLUMN_LIMIT),
  );

  return items.map((item, index) => {
    if (item.type === ItemType.Blank) {
      return index > 0 && index < items.length - 1 ? '' : '---';
    }
    const start = formatItemStart(item, memoryMarker, language);
    if (item.type !== ItemType.Challenge || item.response === undefined) {
      return item.centered ? `-> ${start} <-` : start;
    }
    const response = escapeText(item.response);
    if (item.centered) {
      return `-> ${start} ${'.'.repeat(MIN_LEADER_DOTS)} ${response} <-`;
    }
    const dots = Math.max(
      MIN_LEADER_DOTS,
      leaderColumn + MIN_LEADER_DOTS - countColumns(start),
    );
    return `${start} ${'.'.repeat(dots)} ${response}`;
  });
}

/** An item's line up to its leader: its indent, its marker and its text or challenge. */
function formatItemStart(
  item: Exclude<ChecklistItem, { type: ItemType.Blank }>,
  memoryMarker: string,
  language: Language,
): string {
  const indent = '  '.repeat(item.indent ?? 0);
  switch (item.type) {
    case ItemType.Challenge: {
      const marker =
        item.memory && memoryMarker !== '' ? `${memoryMarker} ` : '';
      return `${indent}${marker}${escapeChallenge(item.challenge, memoryMarker)}`;
    }
    case ItemType.Title:
      return `${indent}### ${escapeText(item.text)}`;
    case ItemType.Text:
      return `${indent}> ${escapeText(item.text)}`;
    case ItemType.Note:
    case ItemType.Caution:
    case ItemType.Warning:
      return `${indent}${spellKeyword(item.type, escapeText(item.text), language)}`;
  }
}

function escapeText(text: string): string {
  return text.replaceAll('\\', '\\\\');
}

/** Escapes what would make a challenge read as something else: a leader inside it, and a marker at its start, whatever direction marks it is behind. */
function escapeChallenge(challenge: string, memoryMarker: string): string {
  const escaped = escapeText(challenge).replace(LEADER_IN_TEXT, '$1\\$2');
  const opening = escaped.replace(LEADING_MARGIN, '');
  return /^(?:#|>|->)/u.test(opening) ||
    BLANK_MARK.test(opening) ||
    splitKeyword(escaped) !== undefined ||
    findAfterMarker(opening, memoryMarker) !== undefined
    ? `\\${escaped}`
    : escaped;
}
