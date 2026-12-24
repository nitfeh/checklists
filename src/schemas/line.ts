import { z } from 'zod';

import { trimLine } from '@/invisible-characters.js';

/** One line of text: with something in it that shows, no line break and no space at either end. */
export const lineSchema = z
  .string()
  .regex(/^\S(?:.*\S)?$/u)
  .refine((text) => trimLine(text) !== '');
