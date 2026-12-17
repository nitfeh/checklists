import { z } from 'zod';

import { checklistSchema } from '@/schemas/checklist.js';
import { lineSchema } from '@/schemas/line.js';

/** The kind of operation a group's checklists are for. */
export const checklistCategorySchema = z.enum([
  'normal',
  'abnormal',
  'emergency',
]);
export type ChecklistCategory = z.infer<typeof checklistCategorySchema>;

/** Checklists that belong together, all of one category. */
export const checklistGroupSchema = z.strictObject({
  title: lineSchema,
  category: checklistCategorySchema,
  checklists: z.array(checklistSchema),
});
export type ChecklistGroup = z.infer<typeof checklistGroupSchema>;
