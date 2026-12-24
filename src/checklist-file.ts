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

/** How reading a checklist file ended. */
export enum ParseStatus {
  Parsed = 'parsed',
  UnsupportedFormatVersion = 'unsupportedFormatVersion',
  Invalid = 'invalid',
}

/** A checklist file read and valid by its schema. `hasErrors` is true when `findChecklistProblems` finds an error-level problem. */
export interface ParsedChecklistFile {
  status: ParseStatus.Parsed;
  file: ChecklistFile;
  hasErrors: boolean;
}

/** A checklist file in a format newer than this package reads. */
export interface UnsupportedChecklistFormatVersion {
  status: ParseStatus.UnsupportedFormatVersion;
  formatVersion: number;
}

/** A checklist file the schema rejects. */
export interface InvalidChecklistFile {
  status: ParseStatus.Invalid;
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
    return { status: ParseStatus.UnsupportedFormatVersion, formatVersion };
  }

  const result = checklistFileSchema.safeParse(input);
  return result.success
    ? {
        status: ParseStatus.Parsed,
        file: result.data,
        hasErrors: hasChecklistErrors(findChecklistProblems(result.data)),
      }
    : { status: ParseStatus.Invalid, error: result.error };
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

/** The extension of this package's own checklist file. */
export const nclExtension = '.ncl';

/** A checklist file written as this package's own: everything it holds, ids and origins included. */
export interface WrittenNclFile {
  bytes: Uint8Array<ArrayBuffer>;
  fileName: string;
}

/** Writes a checklist file as its JSON, on one line, in UTF-8, named `stem` with `.ncl` after it. `parseChecklistFile` reads it back as the same file. */
export function writeNclFile(
  file: ChecklistFile,
  stem: string,
): WrittenNclFile {
  return {
    bytes: new TextEncoder().encode(JSON.stringify(file)),
    fileName: `${stem}${nclExtension}`,
  };
}
