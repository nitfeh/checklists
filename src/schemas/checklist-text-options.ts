import { z } from 'zod';

import { isKeyword } from '@/checklist-words.js';
import { languageSchema } from '@/schemas/language.js';

/** What starts a memory item in checklist text when no other marker is given. */
export const defaultMemoryMarker = '!';

/** What starts a memory item in checklist text, in any case. Empty for none. It has no space, no direction mark or control and no `\` in it, and doesn't start the way a heading, a text item, a centered line, a blank item or a keyword does. */
export const memoryMarkerSchema = z
  .string()
  .refine(
    (marker) =>
      !/[\s\\\p{Bidi_Control}]/u.test(marker) &&
      !/^(?:#|>|->|-{3,}$)/u.test(marker) &&
      !isKeyword(marker.replace(/:.*$/u, '')),
  );

/** How checklist text is read and written. */
export const checklistTextOptionsSchema = z.strictObject({
  /** `defaultMemoryMarker` when not given. */
  memoryMarker: memoryMarkerSchema.optional(),
  /** The language the metadata keys, the keywords and the tags are written in. The one `findChecklistLanguage` finds when not given. Reading takes both. */
  language: languageSchema.optional(),
});
export type ChecklistTextOptions = z.infer<typeof checklistTextOptionsSchema>;
