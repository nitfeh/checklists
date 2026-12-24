import { listTexts } from '@/checklist-texts.js';
import type { ChecklistFile } from '@/schemas/checklist-file.js';
import { Language } from '@/schemas/language.js';

const ARABIC_LETTER = /(?=\p{L})\p{Script=Arabic}/gu;
const LATIN_LETTER = /(?=\p{L})\p{Script=Latin}/gu;

/** Returns the language a file's texts are mostly in: Arabic when they hold more Arabic letters than Latin ones, English otherwise. */
export function findChecklistLanguage(file: ChecklistFile): Language {
  let lead = 0;
  for (const text of listTexts(file).flatMap(({ texts }) => texts)) {
    lead +=
      countMatches(text, ARABIC_LETTER) - countMatches(text, LATIN_LETTER);
  }
  return lead > 0 ? Language.Arabic : Language.English;
}

function countMatches(text: string, pattern: RegExp): number {
  return text.match(pattern)?.length ?? 0;
}
