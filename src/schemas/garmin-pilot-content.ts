import { z } from 'zod';

const text = z.string().nullish();
const ids = z.array(z.string());

const garminPilotItemSchema = z.object({
  uuid: z.string(),
  title: text,
  action: text,
  itemType: z.number(),
});
export type GarminPilotItem = z.infer<typeof garminPilotItemSchema>;

const garminPilotChecklistSchema = z.object({
  uuid: z.string(),
  name: text,
  checklistItems: ids,
  type: z.number(),
  subtype: z.number().nullish(),
  completionItem: z.number().nullish(),
});
export type GarminPilotChecklist = z.infer<typeof garminPilotChecklistSchema>;

const garminPilotBinderSchema = z.object({
  uuid: z.string(),
  name: text,
  checklists: ids,
});

/** What is read of the `content.json` in a Garmin Pilot file. A key it does not name is passed over: a later version of the app may add some. */
export const garminPilotContentSchema = z.object({
  dataModelVersion: z.number(),
  packageTypeVersion: z.number(),
  name: text,
  type: z.literal('checklistBinder'),
  objects: z.array(
    z.object({
      checklists: z.array(garminPilotChecklistSchema),
      binders: z.array(garminPilotBinderSchema),
      checklistItems: z.array(garminPilotItemSchema),
    }),
  ),
});
export type GarminPilotContent = z.infer<typeof garminPilotContentSchema>;
