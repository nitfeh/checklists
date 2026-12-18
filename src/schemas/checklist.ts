import { z } from 'zod';

import { checklistItemSchema } from '@/schemas/checklist-item.js';
import { checklistOriginSchema } from '@/schemas/checklist-origin.js';
import { entryVersionSchema, libraryIdSchema } from '@/schemas/library-id.js';
import { lineSchema } from '@/schemas/line.js';

/** One titled list of items, such as "Before takeoff". In a library it is an entry, with an `id` and a `version`, both or neither. `origin` is the entry it was taken from. */
export const checklistSchema = z
  .strictObject({
    title: lineSchema,
    items: z.array(checklistItemSchema),
    id: libraryIdSchema.optional(),
    version: entryVersionSchema.optional(),
    origin: checklistOriginSchema.optional(),
  })
  .refine(
    (checklist) =>
      (checklist.id === undefined) === (checklist.version === undefined),
  );
export type Checklist = z.infer<typeof checklistSchema>;
