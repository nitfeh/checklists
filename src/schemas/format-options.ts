import { z } from 'zod';

import { lineSchema } from '@/schemas/line.js';

/** How a checklist file is written. */
export const writeOptionsSchema = z.strictObject({
  /** The longest line, in characters. One over the format's widest is read as the widest. `garminAce` has no line length and ignores it. */
  width: z.number().int().positive().optional(),
  /** The word that starts a checklist in a `grt` file. GRT's sample file has `LIST`, the HXr guide `CHECKLIST`. */
  grtKeyword: z.enum(['LIST', 'CHECKLIST']).optional(),
});
export type WriteOptions = z.infer<typeof writeOptionsSchema>;

/** How a file from a format with no groups is read. */
export const readOptionsSchema = z.strictObject({
  /** The title of the group a checklist goes into when its own title names no group, for each category. */
  groupTitles: z.strictObject({
    normal: lineSchema,
    abnormal: lineSchema,
    emergency: lineSchema,
  }),
});
export type ReadOptions = z.infer<typeof readOptionsSchema>;
