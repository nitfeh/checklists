import { z } from 'zod';

const text = z.string().nullish();

const foreflightItemSchema = z.object({
  type: text,
  title: text,
  detail: text,
  note: text,
  actions: z.unknown().optional(),
});
export type ForeflightItem = z.infer<typeof foreflightItemSchema>;

const foreflightListSchema = z.object({
  title: text,
  items: z.array(foreflightItemSchema).nullish(),
});

const foreflightSubgroupSchema = z.object({
  title: text,
  items: z.array(foreflightListSchema).nullish(),
});

const foreflightGroupSchema = z.object({
  groupType: z.string(),
  items: z.array(foreflightSubgroupSchema).nullish(),
});

/** What is read of the JSON in a ForeFlight file. A key it does not name is passed over: a later version of the app may add some. */
export const foreflightContentSchema = z.object({
  type: z.literal('checklist'),
  payload: z.object({
    schemaVersion: text,
    metadata: z
      .object({ name: text, detail: text, tailNumber: text })
      .nullish(),
    groups: z.array(foreflightGroupSchema),
  }),
});
export type ForeflightContent = z.infer<typeof foreflightContentSchema>;
