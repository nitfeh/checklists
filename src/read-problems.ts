import type { ChecklistProblemSeverity } from '@/checklist-problems.js';
import type { ChecklistFile } from '@/schemas/checklist-file.js';

/**
 * Why a line of another tool's file could not be read as written. An `error` leaves the line out; a `warning` reads it.
 * - `notUtf8`: a line that is not valid UTF-8, in a file that must be. Read as Windows-1252.
 * - `unreadableLine`: a line that is not in the format.
 * - `lineOutsideChecklist`: a checklist's line where that checklist has not been started.
 * - `checklistOutOfOrder`: a checklist whose number does not follow the one before.
 * - `lineOutOfOrder`: a line whose number does not follow the one before. Lines are read in the order they are in.
 * - `missingText`: a checklist with no title. Its lines are left out with it.
 * - `unevenIndent`: an odd number of leading spaces, read as the level below.
 * - `indentTooDeep`: an indent of more than `maxIndent` levels, read as that many.
 */
export type ChecklistReadProblemCode =
  | 'notUtf8'
  | 'unreadableLine'
  | 'lineOutsideChecklist'
  | 'checklistOutOfOrder'
  | 'lineOutOfOrder'
  | 'missingText'
  | 'unevenIndent'
  | 'indentTooDeep';

/** A problem with one line of another tool's file. `line` counts from 1. */
export interface ChecklistReadProblem {
  code: ChecklistReadProblemCode;
  severity: ChecklistProblemSeverity;
  line: number;
}

/** Another tool's file as read: the checklist file its readable lines make, and its problems in the order of their lines. `hasErrors` is true when a line was left out. */
export interface ReadChecklistResult {
  file: ChecklistFile;
  problems: ChecklistReadProblem[];
  hasErrors: boolean;
}
