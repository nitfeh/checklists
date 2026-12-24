import {
  type ExportLoss,
  LossCode,
  type MetadataLeftOutLoss,
  type TextLocation,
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
    .map((field) => ({ code: LossCode.MetadataLeftOut, field }));
}

/** A tatweel counts as a letter in Unicode, but it says nothing. */
const LETTER_OR_DIGIT = /(?!\u0640)[\p{L}\p{N}]/u;

/** Replaces the characters that a format does not show in the parts of one text, and reports them together. When a letter or a digit has no equivalent, every part comes back empty. */
export function fitCharacters(
  parts: readonly string[],
  characters: ChecklistCharacterSet | undefined,
  location: TextLocation,
  losses: ExportLoss[],
): string[] {
  if (!characters) {
    return [...parts];
  }
  const { excluded, added } = characters;
  const fitted = parts.map((part) =>
    replaceCharacters(
      part,
      (character) =>
        added.includes(character) ||
        (/^[ -~]$/.test(character) && !excluded.includes(character)),
    ),
  );
  const replacements = fitted.flatMap((part) => part.replacements);
  const lost = fitted.flatMap((part) => part.lost);
  if (lost.some((character) => LETTER_OR_DIGIT.test(character))) {
    losses.push({ code: LossCode.LettersNotShown, ...location });
    return parts.map(() => '');
  }
  if (replacements.length > 0) {
    losses.push({
      code: LossCode.CharacterReplaced,
      ...location,
      replacements,
    });
  }
  if (lost.length > 0) {
    losses.push({
      code: LossCode.CharacterLost,
      ...location,
      characters: lost,
    });
  }
  return fitted.map(({ text }) => text);
}
