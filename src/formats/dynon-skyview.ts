import { formatChklst } from '@/formats/chklst-syntax.js';
import type { RenderedFile } from '@/formats/rendered-file.js';
import { renderChecklists } from '@/formats/text-rendering.js';
import type { ChecklistFile } from '@/schemas/checklist-file.js';
import type { ChecklistFormat } from '@/schemas/checklist-format.js';
import type { WriteOptions } from '@/schemas/format-options.js';

/** Dynon SkyView. 31 characters fit a 40% page and 40 a 50% page. */
export const dynonSkyviewFormat: ChecklistFormat = {
  id: 'dynonSkyview',
  destination: 'aircraft',
  extension: '.txt',
  fileName: 'CHECKLIST.txt',
  metadataFields: [],
  carriesGroups: false,
  carriesEmptyChecklists: true,
  itemTypes: ['challenge', 'blank'],
  carriesIndent: false,
  carriesCentering: false,
  carriesMemory: false,
  widths: [31, 40],
  characters: {
    excluded: '|',
    added: '€‡Œ•¥§©®°±¹²³»¼½¾×Øß÷øœ“”–',
  },
};

/** Lays out a checklist file for Dynon SkyView. */
export function renderDynonSkyviewFile(
  file: ChecklistFile,
  { width }: WriteOptions,
): RenderedFile {
  const { checklists, losses } = renderChecklists(
    file,
    dynonSkyviewFormat,
    width,
  );
  return { contents: formatChklst(checklists), losses };
}
