import { z } from 'zod';

/** The id of a library or of one of its entries: 1 to 64 letters, digits, `-` and `_`. The engine makes UUIDs, which fit; a caller may set a shorter one. */
export const libraryIdSchema = z.string().regex(/^[A-Za-z0-9_-]{1,64}$/u);
export type LibraryId = z.infer<typeof libraryIdSchema>;

/** An entry's version, which the person who changes the entry raises. */
export const entryVersionSchema = z.number().int().min(1);
