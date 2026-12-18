import { z } from 'zod';

import {
  type ChecklistFileParseResult,
  parseChecklistFile,
} from '@/checklist-file.js';
import {
  type ParsedChecklistText,
  parseChecklistText,
} from '@/checklist-text.js';
import { detectFormat } from '@/format-detection.js';
import { readChklst } from '@/formats/chklst-syntax.js';
import { readForeflight } from '@/formats/foreflight.js';
import { readGarminAce } from '@/formats/garmin-ace.js';
import { readGarminPilot } from '@/formats/garmin-pilot.js';
import { readGrt } from '@/formats/grt.js';
import type { ReadChecklistResult } from '@/read-problems.js';
import type { ChecklistFormatId } from '@/schemas/checklist-format.js';
import type { ReadOptions } from '@/schemas/format-options.js';

/** Reads a Dynon SkyView checklist file. Never throws: a line it cannot read is left out and reported. */
export function readDynonSkyviewFile(
  bytes: Uint8Array,
  options: ReadOptions,
): ReadChecklistResult {
  return readChklst(bytes, options, { mustBeUtf8: true });
}

/** Reads an Advanced Flight Systems checklist file. Never throws: a line it cannot read is left out and reported. */
export function readAfsFile(
  bytes: Uint8Array,
  options: ReadOptions,
): ReadChecklistResult {
  return readChklst(bytes, options, { mustBeUtf8: false });
}

/** Reads a GRT checklist file, with either keyword for a checklist. Never throws: a line it cannot read is left out and reported. */
export function readGrtFile(
  bytes: Uint8Array,
  options: ReadOptions,
): ReadChecklistResult {
  return readGrt(bytes, options);
}

/** Reads a Garmin avionics checklist file. A group with no title gets the title given for normal ones. Never throws: a line it cannot read is left out and reported, and a damaged file is read as far as it goes. */
export function readGarminAceFile(
  bytes: Uint8Array,
  options: ReadOptions,
): ReadChecklistResult {
  return readGarminAce(bytes, options);
}

/** Reads a Garmin Pilot checklist binder. Checklists are gathered into a group for each section they are shown in, with the title given for it. Whether an item was checked is not read, and a file that unpacks to more than 16 MiB is not read at all. Never rejects: what it cannot read is left out and reported. */
export function readGarminPilotFile(
  bytes: Uint8Array,
  options: ReadOptions,
): Promise<ReadChecklistResult> {
  return readGarminPilot(bytes, options);
}

/** Reads a ForeFlight checklist. Each subgroup is read as a group of the category it is under, and a check item's note as a note item for each of its lines. Never rejects: what it cannot read is left out and reported. */
export function readForeflightFile(
  bytes: Uint8Array,
  options: ReadOptions,
): Promise<ReadChecklistResult> {
  return readForeflight(bytes, options);
}

/** Another tool's file, read by its format's reader. */
export type ReadFormatFileResult = ReadChecklistResult & {
  status: 'read';
  format: ChecklistFormatId;
};

/** Checklist text, read by `parseChecklistText`. */
export type ReadChecklistTextResult = ParsedChecklistText & {
  status: 'read';
  format: 'checklistText';
};

/** A checklist file's JSON, read by `parseChecklistFile`. */
export type ReadChecklistJsonResult = ChecklistFileParseResult & {
  format: 'checklistFile';
};

/** A file whose format could not be told. Nothing is read. */
export interface UnknownChecklistFormat {
  status: 'unknownFormat';
}

/** The outcome of reading a file of any format: the result its reader gives, with the format it was read as. */
export type ReadAnyChecklistFileResult =
  | ReadFormatFileResult
  | ReadChecklistTextResult
  | ReadChecklistJsonResult
  | UnknownChecklistFormat;

const readers: Record<
  ChecklistFormatId,
  (
    bytes: Uint8Array,
    options: ReadOptions,
  ) => ReadChecklistResult | Promise<ReadChecklistResult>
> = {
  dynonSkyview: readDynonSkyviewFile,
  afs: readAfsFile,
  grt: readGrtFile,
  garminAce: readGarminAceFile,
  garminPilot: readGarminPilotFile,
  foreflight: readForeflightFile,
};

/** Reads a file of any format this package reads, found by `detectFormat` from its bytes and its name. Never rejects. */
export async function readChecklistFile(
  bytes: Uint8Array,
  fileName: string | undefined,
  options: ReadOptions,
): Promise<ReadAnyChecklistFileResult> {
  const format = await detectFormat(bytes, fileName);
  if (format === undefined) {
    return { status: 'unknownFormat' };
  }
  if (format === 'checklistFile') {
    return { ...parseChecklistJson(bytes), format };
  }
  if (format === 'checklistText') {
    const text = new TextDecoder().decode(bytes);
    const { memoryMarker } = options;
    return {
      ...parseChecklistText(
        text,
        memoryMarker === undefined ? {} : { memoryMarker },
      ),
      status: 'read',
      format,
    };
  }
  return { ...(await readers[format](bytes, options)), status: 'read', format };
}

/** Reads a checklist file's JSON from its bytes. Bytes that are not UTF-8 or not JSON are `invalid`, with one issue at the root. */
function parseChecklistJson(bytes: Uint8Array): ChecklistFileParseResult {
  let json: unknown;
  try {
    json = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  } catch {
    return {
      status: 'invalid',
      error: new z.ZodError([
        {
          code: 'custom',
          message: 'Not JSON in UTF-8',
          path: [],
          input: undefined,
        },
      ]),
    };
  }
  return parseChecklistFile(json);
}
