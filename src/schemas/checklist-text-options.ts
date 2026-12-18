import { z } from 'zod';

/** What starts a memory item in checklist text when no other marker is given. */
export const defaultMemoryMarker = '!';

/** What starts a memory item in checklist text, in any case. Empty for none. It has no space in it and no `\`, and doesn't start the way a heading, a text item, a centered line, a blank item or a keyword does. */
export const memoryMarkerSchema = z
  .string()
  .refine(
    (marker) =>
      !/[\s\\]/u.test(marker) &&
      !/^(?:#|>|->|-{3,}$|(?:note|caution|warning)(?::|$))/iu.test(marker),
  );

/** How checklist text is read and written. */
export const checklistTextOptionsSchema = z.strictObject({
  /** `defaultMemoryMarker` when not given. */
  memoryMarker: memoryMarkerSchema.optional(),
});
export type ChecklistTextOptions = z.infer<typeof checklistTextOptionsSchema>;
