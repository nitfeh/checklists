import type { ChecklistMetadata } from '@/schemas/checklist-file.js';
import type { Category } from '@/schemas/checklist-group.js';
import type { ItemType } from '@/schemas/checklist-item.js';
import type { CharacterReplacement } from '@/text-fitting.js';

/** A metadata field. */
export interface MetadataLocation {
  field: keyof ChecklistMetadata;
}

/** A group's title. */
export interface GroupLocation {
  groupIndex: number;
}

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

/** Any text of a checklist file. */
export type TextLocation = MetadataLocation | GroupLocation | LineLocation;

/** What an `ExportLoss` reports, or a `ChecklistTextLoss`. */
export enum LossCode {
  MetadataLeftOut = 'metadataLeftOut',
  GroupTitleLeftOut = 'groupTitleLeftOut',
  GroupTitleReplaced = 'groupTitleReplaced',
  MissingName = 'missingName',
  GroupTitleJoined = 'groupTitleJoined',
  CategoryLeftOut = 'categoryLeftOut',
  EmptyGroupLeftOut = 'emptyGroupLeftOut',
  EmptyChecklistLeftOut = 'emptyChecklistLeftOut',
  BlankLeftOut = 'blankLeftOut',
  ItemTypeSpelledOut = 'itemTypeSpelledOut',
  ItemTypeLeftOut = 'itemTypeLeftOut',
  MemoryLeftOut = 'memoryLeftOut',
  IdLeftOut = 'idLeftOut',
  OriginLeftOut = 'originLeftOut',
  IndentSpelledOut = 'indentSpelledOut',
  IndentLeftOut = 'indentLeftOut',
  CenteringLeftOut = 'centeringLeftOut',
  LineWrapped = 'lineWrapped',
  TitleOverWidth = 'titleOverWidth',
  CharacterReplaced = 'characterReplaced',
  CharacterLost = 'characterLost',
  LettersNotShown = 'lettersNotShown',
  LongRun = 'longRun',
  EmergencyNotOnPage6 = 'emergencyNotOnPage6',
}

/** A metadata field the format has no place for. */
export interface MetadataLeftOutLoss extends MetadataLocation {
  code: LossCode.MetadataLeftOut;
}

/** A group's title is not shown with these checklists. */
export interface GroupTitleLeftOutLoss {
  code: LossCode.GroupTitleLeftOut;
  groupIndex: number;
  checklistIndexes: number[];
}

/** Where Garmin Pilot shows a checklist: one of four sections for normal ones, or the one for its category. */
export enum Section {
  Preflight = 'preflight',
  TakeoffCruise = 'takeoffCruise',
  Landing = 'landing',
  Other = 'other',
  Abnormal = 'abnormal',
  Emergency = 'emergency',
}

/** A group's checklists go into a section the display names itself, with those of any other group in it. The group's title is not shown. */
export interface GroupTitleReplacedLoss {
  code: LossCode.GroupTitleReplaced;
  groupIndex: number;
  section: Section;
}

/** The file has no name where the format needs one. It gets the value of `field`, or an empty name when there is none. */
export interface MissingNameLoss {
  code: LossCode.MissingName;
  field?: 'makeAndModel' | 'registration';
}

/** A group's title is written in front of the titles of these checklists. */
export interface GroupTitleJoinedLoss {
  code: LossCode.GroupTitleJoined;
  groupIndex: number;
  checklistIndexes: number[];
}

/** Nothing in the titles the format shows says which category these checklists are. */
export interface CategoryLeftOutLoss {
  code: LossCode.CategoryLeftOut;
  groupIndex: number;
  category: Category;
  checklistIndexes: number[];
}

/** A group with no checklists is not written. */
export interface EmptyGroupLeftOutLoss {
  code: LossCode.EmptyGroupLeftOut;
  groupIndex: number;
}

/** A checklist with nothing to show is not written. */
export interface EmptyChecklistLeftOutLoss {
  code: LossCode.EmptyChecklistLeftOut;
  groupIndex: number;
  checklistIndex: number;
}

/** A blank item is not written. */
export interface BlankLeftOutLoss extends ItemLocation {
  code: LossCode.BlankLeftOut;
}

/** An item's type is written into its text. */
export interface ItemTypeSpelledOutLoss extends ItemLocation {
  code: LossCode.ItemTypeSpelledOut;
  type: ItemType;
}

/** Nothing tells an item's type: it looks like a challenge, or like a note in a `garminPilot` file. */
export interface ItemTypeLeftOutLoss extends ItemLocation {
  code: LossCode.ItemTypeLeftOut;
  type: ItemType;
}

/** A memory item is written as any other challenge. */
export interface MemoryLeftOutLoss extends ItemLocation {
  code: LossCode.MemoryLeftOut;
}

/** An id, and a checklist's version with it, is not written: the file's when there is no location. Only checklist text reports it; a target never does. */
export interface IdLeftOutLoss {
  code: LossCode.IdLeftOut;
  groupIndex?: number;
  checklistIndex?: number;
}

/** Where a checklist was taken from is not written, so it is no longer tied to its library. Only checklist text reports it; a target never does. */
export interface OriginLeftOutLoss {
  code: LossCode.OriginLeftOut;
  groupIndex: number;
  checklistIndex: number;
}

/** An item's indent is written as spaces, which the display may not show. */
export interface IndentSpelledOutLoss extends ItemLocation {
  code: LossCode.IndentSpelledOut;
  indent: number;
}

/** An item is not indented. */
export interface IndentLeftOutLoss extends ItemLocation {
  code: LossCode.IndentLeftOut;
  indent: number;
}

/** A centered item is not centered. */
export interface CenteringLeftOutLoss extends ItemLocation {
  code: LossCode.CenteringLeftOut;
}

/** An item is longer than a line and takes several, each a line of its own on the display. */
export interface LineWrappedLoss extends ItemLocation {
  code: LossCode.LineWrapped;
  lineCount: number;
}

/** A checklist's title is longer than a line. It is written whole, and the display may cut it. */
export interface TitleOverWidthLoss {
  code: LossCode.TitleOverWidth;
  groupIndex: number;
  checklistIndex: number;
  length: number;
  width: number;
}

/** Characters the format does not show are written as their nearest equivalent. */
export type CharacterReplacedLoss = TextLocation & {
  code: LossCode.CharacterReplaced;
  replacements: CharacterReplacement[];
};

/** Symbols the format does not show, with no equivalent, are written as `?`. */
export type CharacterLostLoss = TextLocation & {
  code: LossCode.CharacterLost;
  characters: string[];
};

/** A text has letters or digits the format does not show, with no equivalent, so it can't be read. A metadata field is left empty; for any other text, no file is made. */
export type LettersNotShownLoss = TextLocation & {
  code: LossCode.LettersNotShown;
};

/** The Garmin displays that can show a blank page for a long run of characters with no space. */
export enum Display {
  /** G900, G950 and G1000, over 40 characters. */
  G1000 = 'g1000',
  /** G2000, G3000 and G5000, over 18. */
  G3000 = 'g3000',
}

/** A run of `length` characters with no space, which can blank the page on `displays`. It is written as it is. */
export type LongRunLoss = TextLocation & {
  code: LossCode.LongRun;
  length: number;
  displays: Display[];
};

/** The sixth checklist, which an `afs` display opens in flight, is not an emergency one. It has no location when there are fewer than six. */
export interface EmergencyNotOnPage6Loss {
  code: LossCode.EmergencyNotOnPage6;
  groupIndex?: number;
  checklistIndex?: number;
}

/** Something a format does not carry as the checklist file has it. */
export type ExportLoss =
  | MetadataLeftOutLoss
  | MissingNameLoss
  | GroupTitleLeftOutLoss
  | GroupTitleJoinedLoss
  | GroupTitleReplacedLoss
  | CategoryLeftOutLoss
  | EmptyGroupLeftOutLoss
  | EmptyChecklistLeftOutLoss
  | BlankLeftOutLoss
  | ItemTypeSpelledOutLoss
  | ItemTypeLeftOutLoss
  | MemoryLeftOutLoss
  | IndentSpelledOutLoss
  | IndentLeftOutLoss
  | CenteringLeftOutLoss
  | LineWrappedLoss
  | TitleOverWidthLoss
  | CharacterReplacedLoss
  | CharacterLostLoss
  | LettersNotShownLoss
  | LongRunLoss
  | EmergencyNotOnPage6Loss;
