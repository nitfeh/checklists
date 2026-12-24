import { type ExportLoss, LossCode } from '@/export-losses.js';
import { formatChklst, formatChklstPrefix } from '@/formats/chklst-syntax.js';
import type { RenderedFile } from '@/formats/rendered-file.js';
import {
  type RenderedChecklist,
  renderChecklists,
} from '@/formats/text-rendering.js';
import type { ChecklistFile } from '@/schemas/checklist-file.js';
import {
  type ChecklistFormat,
  Destination,
  Format,
} from '@/schemas/checklist-format.js';
import { Category } from '@/schemas/checklist-group.js';
import { ItemType } from '@/schemas/checklist-item.js';
import type { WriteOptions } from '@/schemas/format-options.js';

/** Advanced Flight Systems. A line's 96 characters count what stands in front of its text. */
export const afsFormat: ChecklistFormat = {
  id: Format.Afs,
  destination: Destination.Aircraft,
  extension: '.AFD',
  fileName: 'CHKLST.AFD',
  metadataFields: [],
  carriesGroups: false,
  carriesEmptyChecklists: true,
  itemTypes: [ItemType.Challenge, ItemType.Blank],
  carriesIndent: false,
  carriesCentering: false,
  carriesMemory: false,
  widths: [96],
  characters: { excluded: ',', added: '' },
};

/** The page the [CHECK] button opens with the engine above 1250 RPM, counted from 1. */
const IN_FLIGHT_PAGE = 6;

/** Lays out a checklist file for Advanced Flight Systems. An empty checklist gets one empty line, so the pages after it stay where they are. */
export function renderAfsFile(
  file: ChecklistFile,
  { width }: WriteOptions,
): RenderedFile {
  const { checklists, losses } = renderChecklists(
    file,
    afsFormat,
    width,
    (checklistNumber, lineNumber) =>
      formatChklstPrefix(checklistNumber, lineNumber).length,
  );
  return {
    contents: formatChklst(
      checklists.map((checklist) =>
        checklist.lines.length === 0
          ? { ...checklist, lines: [''] }
          : checklist,
      ),
    ),
    losses: [...losses, ...findPageLosses(checklists)],
  };
}

function findPageLosses(
  checklists: readonly RenderedChecklist[],
): ExportLoss[] {
  const opened = checklists[IN_FLIGHT_PAGE - 1];
  if (checklists.length === 0 || opened?.category === Category.Emergency) {
    return [];
  }
  return [
    {
      code: LossCode.EmergencyNotOnPage6,
      ...(opened && {
        groupIndex: opened.groupIndex,
        checklistIndex: opened.checklistIndex,
      }),
    },
  ];
}
