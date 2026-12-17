import { z } from 'zod';

import { checklistGroupSchema } from '@/schemas/checklist-group.js';
import { lineSchema } from '@/schemas/line.js';

/** The checklist file format this package reads and writes. */
export const checklistFormatVersion = 1;

/** What a checklist file says about itself and the aircraft it is for. */
export const checklistMetadataSchema = z.strictObject({
  name: lineSchema.optional(),
  makeAndModel: lineSchema.optional(),
  registration: lineSchema.optional(),
  description: lineSchema.optional(),
  manufacturer: lineSchema.optional(),
  copyright: lineSchema.optional(),
});
export type ChecklistMetadata = z.infer<typeof checklistMetadataSchema>;

/** An aircraft's checklists as saved and shared: the format version, the metadata and the groups. */
export const checklistFileSchema = z.strictObject({
  formatVersion: z.literal(checklistFormatVersion),
  metadata: checklistMetadataSchema,
  groups: z.array(checklistGroupSchema),
});
export type ChecklistFile = z.infer<typeof checklistFileSchema>;
