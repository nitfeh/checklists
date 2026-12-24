import { z } from 'zod';

import { checklistSchema } from '@/schemas/checklist.js';
import { lineSchema } from '@/schemas/line.js';

/** The kind of operation a group's checklists are for. */
export enum Category {
  Normal = 'normal',
  Abnormal = 'abnormal',
  Emergency = 'emergency',
}
export const categorySchema = z.enum(Category);

/** Checklists that belong together, all of one category. */
export const checklistGroupSchema = z.strictObject({
  title: lineSchema,
  category: categorySchema,
  checklists: z.array(checklistSchema),
});
export type ChecklistGroup = z.infer<typeof checklistGroupSchema>;
