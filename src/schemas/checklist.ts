import { z } from 'zod';

import { checklistItemSchema } from '@/schemas/checklist-item.js';
import { lineSchema } from '@/schemas/line.js';

/** One titled list of items, such as "Before takeoff". */
export const checklistSchema = z.strictObject({
  title: lineSchema,
  items: z.array(checklistItemSchema),
});
export type Checklist = z.infer<typeof checklistSchema>;
