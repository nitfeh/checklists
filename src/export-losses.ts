import type { ChecklistMetadata } from '@/schemas/checklist-file.js';
import type { ChecklistCategory } from '@/schemas/checklist-group.js';
import type { ChecklistItemType } from '@/schemas/checklist-item.js';
import type { CharacterReplacement } from '@/text-fitting.js';

/** A checklist's title, or one of its items when `itemIndex` is given. */
export interface LineLocation {
  groupIndex: number;
  checklistIndex: number;
  itemIndex?: number;
}

/** One item of a checklist. */
export interface ItemLocation extends LineLocation {
  itemIndex: number;
}

/** A metadata field the format has no place for. */
export interface MetadataLeftOutLoss {
  code: 'metadataLeftOut';
  field: keyof ChecklistMetadata;
}

/** A group's title is not shown with these checklists. */
export interface GroupTitleLeftOutLoss {
  code: 'groupTitleLeftOut';
  groupIndex: number;
  checklistIndexes: number[];
}

/** A group's title is written in front of the titles of these checklists. */
export interface GroupTitleJoinedLoss {
  code: 'groupTitleJoined';
  groupIndex: number;
  checklistIndexes: number[];
}

/** Nothing in the titles of these checklists says they are abnormal or emergency ones. */
export interface CategoryLeftOutLoss {
  code: 'categoryLeftOut';
  groupIndex: number;
  category: ChecklistCategory;
  checklistIndexes: number[];
}

/** A group with no checklists is not written. */
export interface EmptyGroupLeftOutLoss {
  code: 'emptyGroupLeftOut';
  groupIndex: number;
}

/** A checklist with nothing to show is not written. */
export interface EmptyChecklistLeftOutLoss {
  code: 'emptyChecklistLeftOut';
  groupIndex: number;
  checklistIndex: number;
}

/** A blank item is not written. */
export interface BlankLeftOutLoss extends ItemLocation {
  code: 'blankLeftOut';
}

/** An item's type is written into its text. */
export interface ItemTypeSpelledOutLoss extends ItemLocation {
  code: 'itemTypeSpelledOut';
  type: ChecklistItemType;
}

/** Nothing tells an item's type: it looks like a challenge. */
export interface ItemTypeLeftOutLoss extends ItemLocation {
  code: 'itemTypeLeftOut';
  type: ChecklistItemType;
}

/** An item's indent is written as spaces, which the display may not show. */
export interface IndentSpelledOutLoss extends ItemLocation {
  code: 'indentSpelledOut';
  indent: number;
}

/** A centered item is not centered. */
export interface CenteringLeftOutLoss extends ItemLocation {
  code: 'centeringLeftOut';
}

/** An item is longer than a line and takes several, each a line of its own on the display. */
export interface LineWrappedLoss extends ItemLocation {
  code: 'lineWrapped';
  lineCount: number;
}

/** A checklist's title is longer than a line. It is written whole, and the display may cut it. */
export interface TitleOverWidthLoss {
  code: 'titleOverWidth';
  groupIndex: number;
  checklistIndex: number;
  length: number;
  width: number;
}

/** Characters the format does not show are written as their nearest equivalent. */
export interface CharacterReplacedLoss extends LineLocation {
  code: 'characterReplaced';
  replacements: CharacterReplacement[];
}

/** Characters the format does not show, with no equivalent, are written as `?`. */
export interface CharacterLostLoss extends LineLocation {
  code: 'characterLost';
  characters: string[];
}

/** The sixth checklist, which an `afs` display opens in flight, is not an emergency one. It has no location when there are fewer than six. */
export interface EmergencyNotOnPage6Loss {
  code: 'emergencyNotOnPage6';
  groupIndex?: number;
  checklistIndex?: number;
}

/** Something a format does not carry as the checklist file has it. */
export type ExportLoss =
  | MetadataLeftOutLoss
  | GroupTitleLeftOutLoss
  | GroupTitleJoinedLoss
  | CategoryLeftOutLoss
  | EmptyGroupLeftOutLoss
  | EmptyChecklistLeftOutLoss
  | BlankLeftOutLoss
  | ItemTypeSpelledOutLoss
  | ItemTypeLeftOutLoss
  | IndentSpelledOutLoss
  | CenteringLeftOutLoss
  | LineWrappedLoss
  | TitleOverWidthLoss
  | CharacterReplacedLoss
  | CharacterLostLoss
  | EmergencyNotOnPage6Loss;
