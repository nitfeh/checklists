import { readChklst } from '@/formats/chklst-syntax.js';
import { readForeflight } from '@/formats/foreflight.js';
import { readGarminAce } from '@/formats/garmin-ace.js';
import { readGarminPilot } from '@/formats/garmin-pilot.js';
import { readGrt } from '@/formats/grt.js';
import type { ReadChecklistResult } from '@/read-problems.js';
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

/** Reads a Garmin Pilot checklist binder. Checklists are gathered into a group for each section they are shown in, with the title given for it. Whether an item was checked is not read. Never rejects: what it cannot read is left out and reported. */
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
