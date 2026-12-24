import { z } from 'zod';

import { memoryMarkerSchema } from '@/schemas/checklist-text-options.js';
import { languageSchema } from '@/schemas/language.js';
import { lineSchema } from '@/schemas/line.js';

/** The word that starts a checklist in a `grt` file. GRT's sample file has `LIST`, the HXr guide `CHECKLIST`. */
export enum GrtKeyword {
  List = 'LIST',
  Checklist = 'CHECKLIST',
}

/** How a checklist file is written. */
export const writeOptionsSchema = z.strictObject({
  /** The longest line, in characters. One over the format's widest is read as the widest. `garminAce`, `garminPilot` and `foreflight` have no line length and ignore it. */
  width: z.number().int().positive().optional(),
  /** The language an item's type is spelled out in. The one `findChecklistLanguage` finds when not given. */
  language: languageSchema.optional(),
  /** `GrtKeyword.List` when not given. */
  grtKeyword: z.enum(GrtKeyword).optional(),
  /** Returns this many random bytes, for the ids in a `garminPilot` or `foreflight` file and the IV of a `foreflight` file. The platform's random source when not given. */
  randomBytes: z
    .custom<(length: number) => Uint8Array>(
      (value) => typeof value === 'function',
    )
    .optional(),
});
export type WriteOptions = z.infer<typeof writeOptionsSchema>;

/** How a file from a format with no groups of its own is read. */
export const readOptionsSchema = z.strictObject({
  /** The title of the group a checklist goes into when its own title names no group, for each category. */
  groupTitles: z.strictObject({
    normal: lineSchema,
    abnormal: lineSchema,
    emergency: lineSchema,
    /** The four sections a `garminPilot` file has for normal checklists, in place of `normal`. */
    preflight: lineSchema,
    takeoffCruise: lineSchema,
    landing: lineSchema,
    other: lineSchema,
  }),
  /** What starts a memory item in our own checklist text. `defaultMemoryMarker` when not given. */
  memoryMarker: memoryMarkerSchema.optional(),
});
export type ReadOptions = z.infer<typeof readOptionsSchema>;
