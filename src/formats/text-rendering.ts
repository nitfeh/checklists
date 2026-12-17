import { findCategoryInTitle } from '@/checklist-category.js';
import type { ExportLoss, LineLocation } from '@/export-losses.js';
import { findGroupInTitle } from '@/formats/text-group-title.js';
import {
  type ChecklistFile,
  checklistMetadataSchema,
} from '@/schemas/checklist-file.js';
import type {
  ChecklistCharacterSet,
  ChecklistFormat,
} from '@/schemas/checklist-format.js';
import type {
  ChecklistCategory,
  ChecklistGroup,
} from '@/schemas/checklist-group.js';
import { type ChecklistItem, maxIndent } from '@/schemas/checklist-item.js';
import { replaceCharacters, wrapLine } from '@/text-fitting.js';

/** What one level of indent is written as. */
const INDENT_SPACES = 2;

/** A checklist as a format of plain lines shows it, with where it came from. */
export interface RenderedChecklist {
  groupIndex: number;
  checklistIndex: number;
  category: ChecklistCategory;
  title: string;
  lines: string[];
}

/** The checklists a format of plain lines shows, and what it changes. */
export interface RenderedChecklists {
  checklists: RenderedChecklist[];
  losses: ExportLoss[];
}

/** What a format writes in front of a line and counts in its width. `lineNumber` counts from 1, and is 0 for the title. */
export type MeasurePrefix = (
  checklistNumber: number,
  lineNumber: number,
) => number;

/** Lays out a file's checklists as titles and plain lines that fit a format. */
export function renderChecklists(
  file: ChecklistFile,
  format: ChecklistFormat,
  requestedWidth: number | undefined,
  measurePrefix: MeasurePrefix = () => 0,
): RenderedChecklists {
  const width = findWidth(format, requestedWidth);
  const checklists: RenderedChecklist[] = [];
  const losses: ExportLoss[] = [];

  for (const field of checklistMetadataSchema.keyof().options) {
    if (file.metadata[field] !== undefined) {
      losses.push({ code: 'metadataLeftOut', field });
    }
  }

  file.groups.forEach((group, groupIndex) => {
    if (group.checklists.length === 0) {
      losses.push({ code: 'emptyGroupLeftOut', groupIndex });
      return;
    }
    const titles = joinGroupTitle(group, groupIndex, losses);

    group.checklists.forEach((checklist, checklistIndex) => {
      const location = { groupIndex, checklistIndex };
      const checklistNumber = checklists.length;
      const measureRoom = (lineNumber: number) =>
        width === undefined
          ? undefined
          : width - measurePrefix(checklistNumber, lineNumber);

      const titleLosses: ExportLoss[] = [];
      const [title = ''] = fitCharacters(
        [titles[checklistIndex] ?? checklist.title],
        format.characters,
        location,
        titleLosses,
      );
      const titleRoom = measureRoom(0);
      if (titleRoom !== undefined && title.length > titleRoom) {
        titleLosses.push({
          code: 'titleOverWidth',
          ...location,
          length: title.length,
          width: titleRoom,
        });
      }

      const lines: string[] = [];
      const itemLosses: ExportLoss[] = [];
      checklist.items.forEach((item, itemIndex) => {
        lines.push(
          ...renderItem(
            item,
            { ...location, itemIndex },
            format,
            lines.length + 1,
            measureRoom,
            itemLosses,
          ),
        );
      });

      if (lines.length === 0 && !format.carriesEmptyChecklists) {
        losses.push({ code: 'emptyChecklistLeftOut', ...location });
        return;
      }
      losses.push(...titleLosses, ...itemLosses);
      checklists.push({
        ...location,
        category: group.category,
        title,
        lines,
      });
    });
  });

  return { checklists, losses };
}

function findWidth(
  { widths }: ChecklistFormat,
  requested: number | undefined,
): number | undefined {
  if (requested === undefined) {
    return widths[0];
  }
  return widths.length === 0
    ? requested
    : Math.min(requested, Math.max(...widths));
}

/** The titles a group's checklists are shown with. An abnormal or emergency group's title goes in front of each, unless the checklist's own title names the category. */
function joinGroupTitle(
  { title: groupTitle, category, checklists }: ChecklistGroup,
  groupIndex: number,
  losses: ExportLoss[],
): string[] {
  const joined: number[] = [];
  const leftOut: number[] = [];
  const uncategorized: number[] = [];
  const titles = checklists.map(({ title }, index) => {
    if (category === 'normal' || findCategoryInTitle(title) === category) {
      leftOut.push(index);
      return title;
    }
    joined.push(index);
    const whole = `${groupTitle}: ${title}`;
    if (findGroupInTitle(whole).category !== category) {
      uncategorized.push(index);
    }
    return whole;
  });
  if (leftOut.length > 0) {
    losses.push({
      code: 'groupTitleLeftOut',
      groupIndex,
      checklistIndexes: leftOut,
    });
  }
  if (joined.length > 0) {
    losses.push({
      code: 'groupTitleJoined',
      groupIndex,
      checklistIndexes: joined,
    });
  }
  if (uncategorized.length > 0) {
    losses.push({
      code: 'categoryLeftOut',
      groupIndex,
      category,
      checklistIndexes: uncategorized,
    });
  }
  return titles;
}

function renderItem(
  item: ChecklistItem,
  location: LineLocation & { itemIndex: number },
  format: ChecklistFormat,
  lineNumber: number,
  measureRoom: (lineNumber: number) => number | undefined,
  losses: ExportLoss[],
): string[] {
  if (item.type === 'blank') {
    if (format.itemTypes.includes('blank')) {
      return [''];
    }
    losses.push({ code: 'blankLeftOut', ...location });
    return [];
  }

  if (!format.itemTypes.includes(item.type)) {
    losses.push({
      code: item.type === 'text' ? 'itemTypeLeftOut' : 'itemTypeSpelledOut',
      ...location,
      type: item.type,
    });
  }
  if (item.centered) {
    losses.push({ code: 'centeringLeftOut', ...location });
  }
  if (item.indent !== undefined) {
    losses.push({
      code: 'indentSpelledOut',
      ...location,
      indent: item.indent,
    });
  }

  const [text = '', response] = fitCharacters(
    spellItem(item),
    format.characters,
    location,
    losses,
  );
  const indent = INDENT_SPACES * (item.indent ?? 0);
  const breakLines = (room: number | undefined) =>
    breakItem(text, response, room, indent);

  // A later line may have a longer prefix than the first, so what fits the first may not fit it.
  let lines = breakLines(measureRoom(lineNumber));
  lines = breakLines(measureRoom(lineNumber + lines.length - 1));
  if (lines.length > 1) {
    losses.push({ code: 'lineWrapped', ...location, lineCount: lines.length });
  }
  return lines;
}

/** An item's text with its type spelled out, then a challenge's response if it has one. */
function spellItem(item: Exclude<ChecklistItem, { type: 'blank' }>): string[] {
  switch (item.type) {
    case 'challenge':
      return item.response === undefined
        ? [item.challenge]
        : [item.challenge, item.response];
    case 'title':
      return [`* ${item.text} *`];
    case 'text':
      return [item.text];
    case 'note':
    case 'caution':
    case 'warning':
      return [`${item.type.toUpperCase()}: ${item.text}`];
  }
}

/** Breaks an item into lines that fit, each after the first one level deeper, down to the deepest. A response that does not fit beside its challenge starts a line. */
function breakItem(
  text: string,
  response: string | undefined,
  room: number | undefined,
  indent: number,
): string[] {
  const whole = response === undefined ? text : `${text} - ${response}`;
  if (room === undefined || indent + whole.length <= room) {
    return [' '.repeat(indent) + whole];
  }
  const hanging = Math.min(indent + INDENT_SPACES, maxIndent * INDENT_SPACES);
  if (response === undefined) {
    return wrapLine(text, room, indent, hanging);
  }
  // The dash stays on the line of the word before it.
  return [
    ...wrapLine(`${text}\u00A0-`, room, indent, hanging).map((line) =>
      line.replace('\u00A0', ' '),
    ),
    ...wrapLine(response, room, hanging),
  ];
}

/** Replaces the characters that a format does not show in the parts of an item or a title, and reports them together. */
function fitCharacters(
  parts: readonly string[],
  { excluded, added }: ChecklistCharacterSet,
  location: LineLocation,
  losses: ExportLoss[],
): string[] {
  const fitted = parts.map((part) =>
    replaceCharacters(
      part,
      (character) =>
        added.includes(character) ||
        (/^[ -~]$/.test(character) && !excluded.includes(character)),
    ),
  );
  const replacements = fitted.flatMap((part) => part.replacements);
  const characters = fitted.flatMap((part) => part.lost);
  if (replacements.length > 0) {
    losses.push({ code: 'characterReplaced', ...location, replacements });
  }
  if (characters.length > 0) {
    losses.push({ code: 'characterLost', ...location, characters });
  }
  return fitted.map(({ text }) => text);
}
