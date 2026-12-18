import { z } from 'zod';

import type { ChecklistMetadata } from '@/schemas/checklist-file.js';
import type { ChecklistItemType } from '@/schemas/checklist-item.js';

/** The formats this package writes and reads, each named for the tool its file is for. */
export const checklistFormatIdSchema = z.enum([
  'dynonSkyview',
  'afs',
  'grt',
  'garminAce',
  'garminPilot',
  'foreflight',
]);
export type ChecklistFormatId = z.infer<typeof checklistFormatIdSchema>;

/** The characters a format shows: printable ASCII without `excluded`, and those in `added`. */
export interface ChecklistCharacterSet {
  excluded: string;
  added: string;
}

/** A format and what it carries. */
export interface ChecklistFormat {
  id: ChecklistFormatId;
  /** With its dot. */
  extension: string;
  /** The name a written file is given. */
  fileName: string;
  /** The metadata fields it has a place for. The others are left out. */
  metadataFields: readonly (keyof ChecklistMetadata)[];
  carriesGroups: boolean;
  carriesEmptyChecklists: boolean;
  /** The item types that stay themselves. The others are spelled out, or left out. */
  itemTypes: readonly ChecklistItemType[];
  carriesIndent: boolean;
  carriesCentering: boolean;
  /** Whether it marks memory items. */
  carriesMemory: boolean;
  /** The longest lines it shows, in characters, the one used by default first. Empty when no limit is documented. */
  widths: readonly number[];
  /** Undefined when it shows any. */
  characters: ChecklistCharacterSet | undefined;
}
