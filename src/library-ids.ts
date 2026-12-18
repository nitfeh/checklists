import { createRandomBytes, formatUuid } from '@/formats/uuid.js';
import type { ChecklistFile } from '@/schemas/checklist-file.js';
import type { WriteOptions } from '@/schemas/format-options.js';

/** Gives a file, and each of its checklists, an id where it has none: a UUID, from `randomBytes` or the platform's random source. A checklist given an id gets version 1. The file is returned as it was when nothing is missing, so calling it again changes nothing. */
export function fillChecklistIds(
  file: ChecklistFile,
  options: Pick<WriteOptions, 'randomBytes'> = {},
): ChecklistFile {
  const randomBytes = options.randomBytes ?? createRandomBytes;
  const createId = () => formatUuid(randomBytes(16));
  const isMissing =
    file.id === undefined ||
    file.groups.some(({ checklists }) =>
      checklists.some(({ id }) => id === undefined),
    );
  if (!isMissing) {
    return file;
  }

  return {
    ...file,
    id: file.id ?? createId(),
    groups: file.groups.map((group) => ({
      ...group,
      checklists: group.checklists.map((checklist) =>
        checklist.id === undefined
          ? { ...checklist, id: createId(), version: 1 }
          : checklist,
      ),
    })),
  };
}
