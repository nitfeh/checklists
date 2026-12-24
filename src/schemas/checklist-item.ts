import { z } from 'zod';

import { lineSchema } from '@/schemas/line.js';

/** The deepest an item can be indented. */
export const maxIndent = 4;

/** The kinds of line a checklist has. */
export enum ItemType {
  Challenge = 'challenge',
  Title = 'title',
  Text = 'text',
  Note = 'note',
  Caution = 'caution',
  Warning = 'warning',
  Blank = 'blank',
}

const layout = {
  indent: z.number().int().min(1).max(maxIndent).optional(),
  centered: z.literal(true).optional(),
};

const textItem = <Type extends ItemType>(type: Type) =>
  z.strictObject({ type: z.literal(type), text: lineSchema, ...layout });

/** An item to check, with the condition it should be in. `memory` marks one done from memory before the checklist is read. */
export const challengeItemSchema = z.strictObject({
  type: z.literal(ItemType.Challenge),
  challenge: lineSchema,
  response: lineSchema.optional(),
  memory: z.literal(true).optional(),
  ...layout,
});
export type ChallengeItem = z.infer<typeof challengeItemSchema>;

/** A heading inside a checklist. */
export const titleItemSchema = textItem(ItemType.Title);
/** A line of plain text. */
export const textItemSchema = textItem(ItemType.Text);
export const noteItemSchema = textItem(ItemType.Note);
export const cautionItemSchema = textItem(ItemType.Caution);
export const warningItemSchema = textItem(ItemType.Warning);

/** An empty line. */
export const blankItemSchema = z.strictObject({
  type: z.literal(ItemType.Blank),
});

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
      item.type === ItemType.Blank ||
      item.indent === undefined ||
      item.centered === undefined,
  );
export type ChecklistItem = z.infer<typeof checklistItemSchema>;
