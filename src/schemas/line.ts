import { z } from 'zod';

/** One line of text: not empty, with no line break and no space at either end. */
export const lineSchema = z.string().regex(/^\S(?:.*\S)?$/u);
