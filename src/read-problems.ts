import type { ChecklistProblemSeverity } from '@/checklist-problems.js';
import type { GroupLocation, LineLocation } from '@/export-losses.js';
import type { ChecklistFile } from '@/schemas/checklist-file.js';

/**
 * Why a part of another tool's file could not be read as written. An `error` leaves the part out, or says the file is damaged; a `warning` reads it.
 * - `notUtf8`: a line that is not valid UTF-8, in a file that must be. Read as Windows-1252.
 * - `unreadableLine`: a line that is not in the format.
 * - `lineOutsideChecklist`: a checklist's line where that checklist has not been started, or an item or a checklist that nothing in the file refers to.
 * - `checklistOutOfOrder`: a checklist whose number does not follow the one before.
 * - `lineOutOfOrder`: a line whose number does not follow the one before. Lines are read in the order they are in.
 * - `missingText`: an error for a checklist with no title, whose lines are left out with it. A warning for an item with no text, read as a blank, or with a response alone, read as a challenge.
 * - `unevenIndent`: an odd number of leading spaces, read as the level below.
 * - `indentTooDeep`: an indent of more than `maxIndent` levels, read as that many.
 * - `wrongSignature`: a file that does not start as its format does. Nothing is read.
 * - `unknownRevision`: a revision of the format this package does not know, read as the one it knows.
 * - `defaultChecklistLeftOut`: the file opens at a checklist other than its first, which a checklist file does not hold.
 * - `missingGroupTitle`: a group with no title, or a checklist in no group. It gets the title the caller gives normal checklists.
 * - `missingEnd`: a file with no end line. What followed the last line is lost.
 * - `checksumMismatch`: a file whose bytes are not the ones its checksum was made from. Any line may differ from what was written.
 * - `unreadableContents`: a packed file that is damaged, unpacks to more than 16 MiB, or does not hold what its format does. Nothing is read.
 * - `missingReference`: an item or a checklist the file refers to and does not hold.
 * - `otherBinderLeftOut`: a set of checklists after the first. Only the first is read, so two aircraft are never mixed.
 * - `liveDataLeftOut`: an item that shows live data, read as a challenge.
 * - `unknownType`: a type this package does not know. An item is read as a challenge, a checklist or a group as a normal one unless its category is known.
 * - `multilineText`: a text of several lines. A note is read as an item for each, any other text as one line.
 * - `actionsLeftOut`: actions an item carries, which a checklist file does not hold.
 * - `completionLeftOut`: what the app does when a checklist is completed, which a checklist file does not hold, is not what this package writes.
 */
export type ChecklistReadProblemCode =
  | 'notUtf8'
  | 'unreadableLine'
  | 'lineOutsideChecklist'
  | 'checklistOutOfOrder'
  | 'lineOutOfOrder'
  | 'missingText'
  | 'unevenIndent'
  | 'indentTooDeep'
  | 'wrongSignature'
  | 'unknownRevision'
  | 'defaultChecklistLeftOut'
  | 'missingGroupTitle'
  | 'missingEnd'
  | 'checksumMismatch'
  | 'unreadableContents'
  | 'missingReference'
  | 'otherBinderLeftOut'
  | 'liveDataLeftOut'
  | 'unknownType'
  | 'multilineText'
  | 'completionLeftOut'
  | 'actionsLeftOut';

/** A problem with another tool's file. It has neither a `line` nor a `location` when it is about the whole file, or a part left out of a file with no lines. */
export interface ChecklistReadProblem {
  code: ChecklistReadProblemCode;
  severity: ChecklistProblemSeverity;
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
