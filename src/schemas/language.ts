import { z } from 'zod';

/** The languages the words of a checklist are read and written in. */
export enum Language {
  English = 'en',
  Arabic = 'ar',
}
export const languageSchema = z.enum(Language);
