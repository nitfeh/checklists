import { type ExportLoss, LossCode } from '@/export-losses.js';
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
import { type ChecklistFormat, Format } from '@/schemas/checklist-format.js';
import type { WriteOptions } from '@/schemas/format-options.js';

/** How writing a checklist file ended. */
export enum WriteStatus {
  Written = 'written',
  NothingToWrite = 'nothingToWrite',
  NotShown = 'notShown',
}

/** A checklist file written for another tool. */
export interface WrittenChecklistFile {
  status: WriteStatus.Written;
  bytes: Uint8Array<ArrayBuffer>;
  fileName: string;
  losses: ExportLoss[];
}

/** A checklist file with no checklist the format can show. No file is made: a display that loads an empty one loses the checklists it has. */
export interface NothingToWrite {
  status: WriteStatus.NothingToWrite;
  losses: ExportLoss[];
}

/** A checklist file with a title or an item the format can't show the letters of. No file is made: the display would show a step no one can read. */
export interface NotShown {
  status: WriteStatus.NotShown;
  losses: ExportLoss[];
}

/** The outcome of writing a checklist file. */
export type WriteChecklistResult =
  WrittenChecklistFile | NothingToWrite | NotShown;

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

const writers: Record<Format, FormatWriter> = {
  [Format.DynonSkyview]: {
    format: dynonSkyviewFormat,
    render: renderDynonSkyviewFile,
    encode: encodeUtf8,
  },
  [Format.Afs]: {
    format: afsFormat,
    render: renderAfsFile,
    encode: encodeUtf8,
  },
  [Format.Grt]: {
    format: grtFormat,
    render: renderGrtFile,
    encode: encodeUtf8,
  },
  [Format.GarminAce]: {
    format: garminAceFormat,
    render: renderGarminAceFile,
    encode: encodeGarminAce,
  },
  [Format.GarminPilot]: {
    format: garminPilotFormat,
    render: renderGarminPilotFile,
    encode: encodeGarminPilot,
  },
  [Format.Foreflight]: {
    format: foreflightFormat,
    render: renderForeflightFile,
    encode: encodeForeflight,
  },
};

/** Returns what a format leaves out or stores in another form, in the file's order. Library ids, versions and origins, dropped direction marks, and groups put in another order or joined in one section are not reported. */
export function findExportLosses(
  file: ChecklistFile,
  formatId: Format,
  options: WriteOptions = {},
): ExportLoss[] {
  return writers[formatId].render(file, options).losses;
}

/** Writes a checklist file in another tool's format, with the losses `findExportLosses` finds. */
export async function writeChecklistFile(
  file: ChecklistFile,
  formatId: Format,
  options: WriteOptions = {},
): Promise<WriteChecklistResult> {
  const { format, render, encode } = writers[formatId];
  const { contents, losses } = render(file, options);
  if (contents === '') {
    return { status: WriteStatus.NothingToWrite, losses };
  }
  if (losses.some(isUnreadableLine)) {
    return { status: WriteStatus.NotShown, losses };
  }
  return {
    status: WriteStatus.Written,
    bytes: await encode(contents, options),
    fileName: format.fileName,
    losses,
  };
}

/** Whether a loss is a title or an item that can't be read, and not a metadata field. */
function isUnreadableLine(loss: ExportLoss): boolean {
  return loss.code === LossCode.LettersNotShown && !('field' in loss);
}
