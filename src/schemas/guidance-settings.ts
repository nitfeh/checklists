import { z } from 'zod';

import { categorySchema } from '@/schemas/checklist-group.js';
import { lineSchema } from '@/schemas/line.js';

/** Text with a letter or a digit in it. */
const wordsSchema = lineSchema.refine((text) => /[\p{L}\p{N}]/u.test(text));

/** A phase of flight a file should have a checklist for. */
export const guidancePhaseSchema = z.strictObject({
  id: z.string().min(1),
  /** The category of the group its checklist is in. */
  category: categorySchema,
  /** What the title of a checklist for it holds, compared with case, spaces and punctuation removed. Empty when any checklist of the category is one. */
  titles: z.array(wordsSchema),
});
export type GuidancePhase = z.infer<typeof guidancePhaseSchema>;

/** What `findGuidanceCautions` looks for. A check that needs a setting runs only when it is given. */
export const guidanceSettingsSchema = z.strictObject({
  /** Responses that state no status, such as "Checked". */
  statuslessResponses: z.array(wordsSchema).optional(),
  /** Challenges whose response should state a value, such as "Altimeter". Each is found from the start of a word, with case and punctuation removed and whatever follows it, so "Alt" also finds "Alternator". When given, only these are looked at for a response that states no status, and for no response at all, and only in normal checklists. */
  valueChallenges: z.array(wordsSchema).optional(),
  /** The most challenges a checklist should have. */
  maxChecks: z.number().int().positive().optional(),
  /** Words that mark a checklist's last line as its completion line, such as "complete". */
  completionPhrases: z.array(wordsSchema).optional(),
  /** The phases of flight a file should have a checklist for. */
  phases: z.array(guidancePhaseSchema).optional(),
  /** The most memory items a checklist should have. */
  maxMemoryItems: z.number().int().nonnegative().optional(),
});
export type GuidanceSettings = z.infer<typeof guidanceSettingsSchema>;
