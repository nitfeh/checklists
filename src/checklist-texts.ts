import type { TextLocation } from '@/export-losses.js';
import {
  type ChecklistFile,
  type ChecklistMetadata,
  checklistMetadataSchema,
} from '@/schemas/checklist-file.js';
import { type ChecklistItem, ItemType } from '@/schemas/checklist-item.js';

/** What stands in one place of a file: one text, or a challenge and its response. */
export interface LocatedTexts {
  location: TextLocation;
  texts: string[];
}

/** Every text of a file and where it is, in the file's order: the metadata, then each group. Ids and origins are not among them. */
export function listTexts({ metadata, groups }: ChecklistFile): LocatedTexts[] {
  return [
    ...listMetadataTexts(metadata),
    ...groups.flatMap((group, groupIndex) => [
      { location: { groupIndex }, texts: [group.title] },
      ...group.checklists.flatMap(({ title, items }, checklistIndex) => [
        { location: { groupIndex, checklistIndex }, texts: [title] },
        ...items.map((item, itemIndex) => ({
          location: { groupIndex, checklistIndex, itemIndex },
          texts: listItemTexts(item),
        })),
      ]),
    ]),
  ];
}

function listMetadataTexts(metadata: ChecklistMetadata): LocatedTexts[] {
  return checklistMetadataSchema.keyof().options.flatMap((field) => {
    const text = metadata[field];
    return text === undefined ? [] : [{ location: { field }, texts: [text] }];
  });
}

function listItemTexts(item: ChecklistItem): string[] {
  switch (item.type) {
    case ItemType.Blank:
      return [];
    case ItemType.Challenge:
      return item.response === undefined
        ? [item.challenge]
        : [item.challenge, item.response];
    default:
      return [item.text];
  }
}
