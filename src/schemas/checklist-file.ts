import { z } from 'zod';

import { checklistGroupSchema } from '@/schemas/checklist-group.js';
import { libraryIdSchema } from '@/schemas/library-id.js';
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

/** An aircraft's checklists, or a library of them, as saved and shared: the format version, an id, the metadata and the groups. */
export const checklistFileSchema = z.strictObject({
  formatVersion: z.literal(checklistFormatVersion),
  id: libraryIdSchema.optional(),
  metadata: checklistMetadataSchema,
  groups: z.array(checklistGroupSchema),
});
export type ChecklistFile = z.infer<typeof checklistFileSchema>;
