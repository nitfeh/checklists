import type { Severity } from '@/checklist-problems.js';
import type { GroupLocation, LineLocation } from '@/export-losses.js';
import type { ChecklistFile } from '@/schemas/checklist-file.js';

/** Why a part of another tool's file could not be read as written. An `error` leaves the part out, or says the file is damaged; a `warning` reads it. */
export enum ReadCode {
  /** A line that is not valid UTF-8, in a file that must be. Read as Windows-1252. */
  NotUtf8 = 'notUtf8',
  /** A line that is not in the format. */
  UnreadableLine = 'unreadableLine',
  /** A checklist's line where that checklist has not been started, or an item or a checklist that nothing in the file refers to. */
  LineOutsideChecklist = 'lineOutsideChecklist',
  /** A checklist whose number does not follow the one before. */
  ChecklistOutOfOrder = 'checklistOutOfOrder',
  /** A line whose number does not follow the one before. Lines are read in the order they are in. */
  LineOutOfOrder = 'lineOutOfOrder',
  /** An error for a checklist with no title, whose lines are left out with it. A warning for an item with no text, read as a blank, or with a response alone, read as a challenge. */
  MissingText = 'missingText',
  /** An odd number of leading spaces, read as the level below. */
  UnevenIndent = 'unevenIndent',
  /** An indent of more than `maxIndent` levels, read as that many. */
  IndentTooDeep = 'indentTooDeep',
  /** A file that does not start as its format does. Nothing is read. */
  WrongSignature = 'wrongSignature',
  /** A revision of the format this package does not know, read as the one it knows. */
  UnknownRevision = 'unknownRevision',
  /** The file opens at a checklist other than its first, which a checklist file does not hold. */
  DefaultChecklistLeftOut = 'defaultChecklistLeftOut',
  /** A group with no title, or a checklist in no group. It gets the title the caller gives normal checklists. */
  MissingGroupTitle = 'missingGroupTitle',
  /** A file with no end line. What followed the last line is lost. */
  MissingEnd = 'missingEnd',
  /** A file whose bytes are not the ones its checksum was made from. Any line may differ from what was written. */
  ChecksumMismatch = 'checksumMismatch',
  /** A packed file that is damaged, unpacks to more than 16 MiB, or does not hold what its format does. Nothing is read. */
  UnreadableContents = 'unreadableContents',
  /** An item or a checklist the file refers to and does not hold. */
  MissingReference = 'missingReference',
  /** A set of checklists after the first. Only the first is read, so two aircraft are never mixed. */
  OtherBinderLeftOut = 'otherBinderLeftOut',
  /** An item that shows live data, read as a challenge. */
  LiveDataLeftOut = 'liveDataLeftOut',
  /** A type this package does not know. An item is read as a challenge, a checklist or a group as a normal one unless its category is known. */
  UnknownType = 'unknownType',
  /** A text of several lines. A note is read as an item for each, any other text as one line. */
  MultilineText = 'multilineText',
  /** What the app does when a checklist is completed, which a checklist file does not hold, is not what this package writes. */
  CompletionLeftOut = 'completionLeftOut',
  /** Actions an item carries, which a checklist file does not hold. */
  ActionsLeftOut = 'actionsLeftOut',
}

/** A problem with another tool's file. It has neither a `line` nor a `location` when it is about the whole file, or a part left out of a file with no lines. */
export interface ChecklistReadProblem {
  code: ReadCode;
  severity: Severity;
  /** The line of a file that is read line by line, from 1. */
  line?: number;
  /** Where the checklist file has what was read, for a file that is not read line by line. An item left out has the location of its checklist. */
  location?: GroupLocation | LineLocation;
}

/** Another tool's file as read: the checklist file its readable parts make, and its problems in the order they were met. `hasErrors` is true when a part was left out or the file is damaged. */
export interface ReadChecklistResult {
  file: ChecklistFile;
  problems: ChecklistReadProblem[];
  hasErrors: boolean;
}
