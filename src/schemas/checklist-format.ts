import { z } from 'zod';

import type { ChecklistMetadata } from '@/schemas/checklist-file.js';
import type { ItemType } from '@/schemas/checklist-item.js';

/** The formats this package writes and reads, each named for the tool its file is for. */
export enum Format {
  DynonSkyview = 'dynonSkyview',
  Afs = 'afs',
  Grt = 'grt',
  GarminAce = 'garminAce',
  GarminPilot = 'garminPilot',
  Foreflight = 'foreflight',
}
export const formatSchema = z.enum(Format);

/** The characters a format shows: printable ASCII without `excluded`, and those in `added`. */
export interface ChecklistCharacterSet {
  excluded: string;
  added: string;
}

/** Where a format's file is opened. */
export enum Destination {
  /** An app on an electronic flight bag. */
  Efb = 'efb',
  /** A display installed in the aircraft. */
  Aircraft = 'aircraft',
}

/** A format and what it carries. */
export interface ChecklistFormat {
  id: Format;
  destination: Destination;
  /** With its dot. */
  extension: string;
  /** The name a written file is given. */
  fileName: string;
  /** The metadata fields it has a place for. The others are left out. */
  metadataFields: readonly (keyof ChecklistMetadata)[];
  carriesGroups: boolean;
  carriesEmptyChecklists: boolean;
  /** The item types that stay themselves. The others are spelled out, or left out. */
  itemTypes: readonly ItemType[];
  carriesIndent: boolean;
  carriesCentering: boolean;
  /** Whether it marks memory items. */
  carriesMemory: boolean;
  /** The longest lines it shows, in characters, the one used by default first. Empty when no limit is documented. */
  widths: readonly number[];
  /** Undefined when it shows any. */
  characters: ChecklistCharacterSet | undefined;
}
