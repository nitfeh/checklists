import { z } from 'zod';

import { lineSchema } from '@/schemas/line.js';

/** The deepest an item can be indented. */
export const maxIndent = 4;

const layout = {
  indent: z.number().int().min(1).max(maxIndent).optional(),
  centered: z.literal(true).optional(),
};

const textItem = <Type extends string>(type: Type) =>
  z.strictObject({ type: z.literal(type), text: lineSchema, ...layout });

/** An item to check, with the condition it should be in. `memory` marks one done from memory before the checklist is read. */
export const challengeItemSchema = z.strictObject({
  type: z.literal('challenge'),
  challenge: lineSchema,
  response: lineSchema.optional(),
  memory: z.literal(true).optional(),
  ...layout,
});
export type ChallengeItem = z.infer<typeof challengeItemSchema>;

/** A heading inside a checklist. */
export const titleItemSchema = textItem('title');
/** A line of plain text. */
export const textItemSchema = textItem('text');
export const noteItemSchema = textItem('note');
export const cautionItemSchema = textItem('caution');
export const warningItemSchema = textItem('warning');

/** An empty line. */
export const blankItemSchema = z.strictObject({ type: z.literal('blank') });

/** One line of a checklist. An item is indented by `indent` levels or `centered`, never both. */
export const checklistItemSchema = z
  .discriminatedUnion('type', [
    challengeItemSchema,
    titleItemSchema,
    textItemSchema,
    noteItemSchema,
    cautionItemSchema,
    warningItemSchema,
    blankItemSchema,
  ])
  .refine(
    (item) =>
      item.type === 'blank' ||
      item.indent === undefined ||
      item.centered === undefined,
  );
export type ChecklistItem = z.infer<typeof checklistItemSchema>;
export type ChecklistItemType = ChecklistItem['type'];
