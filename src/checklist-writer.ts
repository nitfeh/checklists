import type { ExportLoss } from '@/export-losses.js';
import { afsFormat, renderAfsFile } from '@/formats/afs.js';
import {
  dynonSkyviewFormat,
  renderDynonSkyviewFile,
} from '@/formats/dynon-skyview.js';
import {
  encodeForeflight,
  foreflightFormat,
  renderForeflightFile,
} from '@/formats/foreflight.js';
import {
  encodeGarminAce,
  garminAceFormat,
  renderGarminAceFile,
} from '@/formats/garmin-ace.js';
import {
  encodeGarminPilot,
  garminPilotFormat,
  renderGarminPilotFile,
} from '@/formats/garmin-pilot.js';
import { grtFormat, renderGrtFile } from '@/formats/grt.js';
import type { RenderedFile } from '@/formats/rendered-file.js';
import type { ChecklistFile } from '@/schemas/checklist-file.js';
import type {
  ChecklistFormat,
  ChecklistFormatId,
} from '@/schemas/checklist-format.js';
import type { WriteOptions } from '@/schemas/format-options.js';

/** A checklist file written for another tool. */
export interface WrittenChecklistFile {
  status: 'written';
  bytes: Uint8Array<ArrayBuffer>;
  fileName: string;
  losses: ExportLoss[];
}

/** A checklist file with no checklist the format can show. No file is made: a display that loads an empty one loses the checklists it has. */
export interface NothingToWrite {
  status: 'nothingToWrite';
  losses: ExportLoss[];
}

/** The outcome of writing a checklist file. */
export type WriteChecklistResult = WrittenChecklistFile | NothingToWrite;

interface FormatWriter {
  format: ChecklistFormat;
  render: (file: ChecklistFile, options: WriteOptions) => RenderedFile;
  /** Turns the contents into the file's bytes. */
  encode: (
    contents: string,
    options: WriteOptions,
  ) => Uint8Array<ArrayBuffer> | Promise<Uint8Array<ArrayBuffer>>;
}

const encodeUtf8 = (contents: string) => new TextEncoder().encode(contents);

const writers: Record<ChecklistFormatId, FormatWriter> = {
  dynonSkyview: {
    format: dynonSkyviewFormat,
    render: renderDynonSkyviewFile,
    encode: encodeUtf8,
  },
  afs: { format: afsFormat, render: renderAfsFile, encode: encodeUtf8 },
  grt: { format: grtFormat, render: renderGrtFile, encode: encodeUtf8 },
  garminAce: {
    format: garminAceFormat,
    render: renderGarminAceFile,
    encode: encodeGarminAce,
  },
  garminPilot: {
    format: garminPilotFormat,
    render: renderGarminPilotFile,
    encode: encodeGarminPilot,
  },
  foreflight: {
    format: foreflightFormat,
    render: renderForeflightFile,
    encode: encodeForeflight,
  },
};

/** Returns everything a format does not carry as the checklist file has it, in the file's order. An empty list means nothing is changed. */
export function findExportLosses(
  file: ChecklistFile,
  formatId: ChecklistFormatId,
  options: WriteOptions = {},
): ExportLoss[] {
  return writers[formatId].render(file, options).losses;
}

/** Writes a checklist file in another tool's format, with the losses `findExportLosses` finds. */
export async function writeChecklistFile(
  file: ChecklistFile,
  formatId: ChecklistFormatId,
  options: WriteOptions = {},
): Promise<WriteChecklistResult> {
  const { format, render, encode } = writers[formatId];
  const { contents, losses } = render(file, options);
  return contents === ''
    ? { status: 'nothingToWrite', losses }
    : {
        status: 'written',
        bytes: await encode(contents, options),
        fileName: format.fileName,
        losses,
      };
}
