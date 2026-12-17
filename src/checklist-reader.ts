import { readChklst } from '@/formats/chklst-syntax.js';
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
