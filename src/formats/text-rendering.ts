import { findCategoryInTitle } from '@/checklist-category.js';
import { findChecklistLanguage } from '@/checklist-language.js';
import { spellKeyword } from '@/checklist-words.js';
import {
  type ExportLoss,
  type LineLocation,
  LossCode,
} from '@/export-losses.js';
import { findMetadataLosses, fitCharacters } from '@/formats/format-fitting.js';
import { findGroupInTitle } from '@/formats/text-group-title.js';
import type { ChecklistFile } from '@/schemas/checklist-file.js';
import type { ChecklistFormat } from '@/schemas/checklist-format.js';
import { Category, type ChecklistGroup } from '@/schemas/checklist-group.js';
import {
  type ChecklistItem,
  ItemType,
  maxIndent,
} from '@/schemas/checklist-item.js';
import type { WriteOptions } from '@/schemas/format-options.js';
import type { Language } from '@/schemas/language.js';
import { wrapLine } from '@/text-fitting.js';

/** What one level of indent is written as. */
const INDENT_SPACES = 2;

/** A checklist as a format of plain lines shows it, with where it came from. */
export interface RenderedChecklist {
  groupIndex: number;
  checklistIndex: number;
  category: Category;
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
  options: WriteOptions,
  measurePrefix: MeasurePrefix = () => 0,
): RenderedChecklists {
  const width = findWidth(format, options.width);
  const language = options.language ?? findChecklistLanguage(file);
  const checklists: RenderedChecklist[] = [];
  const losses: ExportLoss[] = findMetadataLosses(file, format);

  file.groups.forEach((group, groupIndex) => {
    if (group.checklists.length === 0) {
      losses.push({ code: LossCode.EmptyGroupLeftOut, groupIndex });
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
          code: LossCode.TitleOverWidth,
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
            language,
            lines.length + 1,
            measureRoom,
            itemLosses,
          ),
        );
      });

      if (lines.length === 0 && !format.carriesEmptyChecklists) {
        losses.push({ code: LossCode.EmptyChecklistLeftOut, ...location });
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
    if (
      category === Category.Normal ||
      findCategoryInTitle(title) === category
    ) {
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
      code: LossCode.GroupTitleLeftOut,
      groupIndex,
      checklistIndexes: leftOut,
    });
  }
  if (joined.length > 0) {
    losses.push({
      code: LossCode.GroupTitleJoined,
      groupIndex,
      checklistIndexes: joined,
    });
  }
  if (uncategorized.length > 0) {
    losses.push({
      code: LossCode.CategoryLeftOut,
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
  language: Language,
  lineNumber: number,
  measureRoom: (lineNumber: number) => number | undefined,
  losses: ExportLoss[],
): string[] {
  if (item.type === ItemType.Blank) {
    if (format.itemTypes.includes(ItemType.Blank)) {
      return [''];
    }
    losses.push({ code: LossCode.BlankLeftOut, ...location });
    return [];
  }

  if (!format.itemTypes.includes(item.type)) {
    losses.push({
      code:
        item.type === ItemType.Text
          ? LossCode.ItemTypeLeftOut
          : LossCode.ItemTypeSpelledOut,
      ...location,
      type: item.type,
    });
  }
  if (item.type === ItemType.Challenge && item.memory) {
    losses.push({ code: LossCode.MemoryLeftOut, ...location });
  }
  if (item.centered) {
    losses.push({ code: LossCode.CenteringLeftOut, ...location });
  }
  if (item.indent !== undefined) {
    losses.push({
      code: LossCode.IndentSpelledOut,
      ...location,
      indent: item.indent,
    });
  }

  const [text = '', response] = fitCharacters(
    spellItem(item, language),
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
    losses.push({
      code: LossCode.LineWrapped,
      ...location,
      lineCount: lines.length,
    });
  }
  return lines;
}

/** An item's text with its type spelled out, then a challenge's response if it has one. */
function spellItem(
  item: Exclude<ChecklistItem, { type: ItemType.Blank }>,
  language: Language,
): string[] {
  switch (item.type) {
    case ItemType.Challenge:
      return item.response === undefined
        ? [item.challenge]
        : [item.challenge, item.response];
    case ItemType.Title:
      return [`* ${item.text} *`];
    case ItemType.Text:
      return [item.text];
    case ItemType.Note:
    case ItemType.Caution:
    case ItemType.Warning:
      return [spellKeyword(item.type, item.text, language)];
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
