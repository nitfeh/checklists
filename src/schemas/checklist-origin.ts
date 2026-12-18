import { z } from 'zod';

import { checklistItemSchema } from '@/schemas/checklist-item.js';
import { entryVersionSchema, libraryIdSchema } from '@/schemas/library-id.js';
import { lineSchema } from '@/schemas/line.js';

/** Where a checklist was taken from: a library's entry, its version, and its title and items as they were when taken. */
export const checklistOriginSchema = z.strictObject({
  libraryId: libraryIdSchema,
  entryId: libraryIdSchema,
  version: entryVersionSchema,
  title: lineSchema,
  items: z.array(checklistItemSchema),
});
export type ChecklistOrigin = z.infer<typeof checklistOriginSchema>;
