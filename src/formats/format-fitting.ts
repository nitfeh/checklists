import type {
  ExportLoss,
  MetadataLeftOutLoss,
  TextLocation,
} from '@/export-losses.js';
import {
  type ChecklistFile,
  checklistMetadataSchema,
} from '@/schemas/checklist-file.js';
import type {
  ChecklistCharacterSet,
  ChecklistFormat,
} from '@/schemas/checklist-format.js';
import { replaceCharacters } from '@/text-fitting.js';

/** Returns a loss for each metadata field a file has and the format has no place for. */
export function findMetadataLosses(
  { metadata }: ChecklistFile,
  { metadataFields }: ChecklistFormat,
): MetadataLeftOutLoss[] {
  return checklistMetadataSchema
    .keyof()
    .options.filter(
      (field) =>
        metadata[field] !== undefined && !metadataFields.includes(field),
    )
    .map((field) => ({ code: 'metadataLeftOut', field }));
}

/** Replaces the characters that a format does not show in the parts of one text, and reports them together. */
export function fitCharacters(
  parts: readonly string[],
  { excluded, added }: ChecklistCharacterSet,
  location: TextLocation,
  losses: ExportLoss[],
): string[] {
  const fitted = parts.map((part) =>
    replaceCharacters(
      part,
      (character) =>
        added.includes(character) ||
        (/^[ -~]$/.test(character) && !excluded.includes(character)),
    ),
  );
  const replacements = fitted.flatMap((part) => part.replacements);
  const characters = fitted.flatMap((part) => part.lost);
  if (replacements.length > 0) {
    losses.push({ code: 'characterReplaced', ...location, replacements });
  }
  if (characters.length > 0) {
    losses.push({ code: 'characterLost', ...location, characters });
  }
  return fitted.map(({ text }) => text);
}
