import type { z } from 'zod';

import {
  findChecklistProblems,
  hasChecklistErrors,
} from '@/checklist-problems.js';
import {
  type ChecklistFile,
  checklistFileSchema,
  checklistFormatVersion,
} from '@/schemas/checklist-file.js';

/** A checklist file read and valid by its schema. `hasErrors` is true when `findChecklistProblems` finds an error-level problem. */
export interface ParsedChecklistFile {
  status: 'parsed';
  file: ChecklistFile;
  hasErrors: boolean;
}

/** A checklist file in a format newer than this package reads. */
export interface UnsupportedChecklistFormatVersion {
  status: 'unsupportedFormatVersion';
  formatVersion: number;
}

/** A checklist file the schema rejects. */
export interface InvalidChecklistFile {
  status: 'invalid';
  error: z.ZodError;
}

/** The outcome of reading a checklist file. */
export type ChecklistFileParseResult =
  | ParsedChecklistFile
  | UnsupportedChecklistFormatVersion
  | InvalidChecklistFile;

/** Reads a checklist file from its parsed JSON. A `formatVersion` that is an integer above `checklistFormatVersion` is reported as unsupported before anything else is checked; any other mistake, a bad version included, is `invalid`. Never throws. */
export function parseChecklistFile(input: unknown): ChecklistFileParseResult {
  const formatVersion = findFormatVersion(input);
  if (
    formatVersion !== undefined &&
    Number.isInteger(formatVersion) &&
    formatVersion > checklistFormatVersion
  ) {
    return { status: 'unsupportedFormatVersion', formatVersion };
  }

  const result = checklistFileSchema.safeParse(input);
  return result.success
    ? {
        status: 'parsed',
        file: result.data,
        hasErrors: hasChecklistErrors(findChecklistProblems(result.data)),
      }
    : { status: 'invalid', error: result.error };
}

function findFormatVersion(input: unknown): number | undefined {
  if (
    typeof input !== 'object' ||
    input === null ||
    !('formatVersion' in input)
  ) {
    return undefined;
  }
  const { formatVersion } = input;
  return typeof formatVersion === 'number' ? formatVersion : undefined;
}
