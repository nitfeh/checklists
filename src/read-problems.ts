import type { ChecklistProblemSeverity } from '@/checklist-problems.js';
import type { ChecklistFile } from '@/schemas/checklist-file.js';

/**
 * Why a line of another tool's file could not be read as written. An `error` leaves the line out, or says the file is damaged; a `warning` reads it.
 * - `notUtf8`: a line that is not valid UTF-8, in a file that must be. Read as Windows-1252.
 * - `unreadableLine`: a line that is not in the format.
 * - `lineOutsideChecklist`: a checklist's line where that checklist has not been started.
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
  | 'checksumMismatch';

/** A problem with one line of another tool's file. `line` counts from 1. */
export interface ChecklistReadProblem {
  code: ChecklistReadProblemCode;
  severity: ChecklistProblemSeverity;
  line: number;
}

/** Another tool's file as read: the checklist file its readable lines make, and its problems in the order of their lines. `hasErrors` is true when a line was left out or the file is damaged. */
export interface ReadChecklistResult {
  file: ChecklistFile;
  problems: ChecklistReadProblem[];
  hasErrors: boolean;
}
