import { describe, expect, it } from 'vitest';

import {
  Category,
  type ChecklistFile,
  checklistFileSchema,
  fillChecklistIds,
} from '@/checklists.js';

const file: ChecklistFile = {
  formatVersion: 1,
  metadata: { makeAndModel: 'Trainer' },
  groups: [
    {
      title: 'Normal',
      category: Category.Normal,
      checklists: [
        { title: 'Before takeoff', items: [] },
        { title: 'Shutdown', items: [], id: 'shutdown', version: 3 },
      ],
    },
  ],
};

/** Gives 0x00…, then 0x01…, and so on. */
function countBytes() {
  let next = 0;
  return (length: number) => new Uint8Array(length).fill(next++);
}

describe('fillChecklistIds', () => {
  it('gives the file and each checklist that has none a UUID, and version 1', () => {
    const filled = fillChecklistIds(file, { randomBytes: countBytes() });
    expect(filled).toEqual({
      ...file,
      id: '00000000-0000-4000-8000-000000000000',
      groups: [
        {
          ...file.groups[0],
          checklists: [
            {
              title: 'Before takeoff',
              items: [],
              id: '01010101-0101-4101-8101-010101010101',
              version: 1,
            },
            { title: 'Shutdown', items: [], id: 'shutdown', version: 3 },
          ],
        },
      ],
    });
    expect(checklistFileSchema.parse(filled)).toEqual(filled);
  });

  it('changes nothing when called again', () => {
    const filled = fillChecklistIds(file);
    expect(fillChecklistIds(filled)).toBe(filled);
  });

  it('makes ids that differ from the platform source', () => {
    const filled = fillChecklistIds(file);
    expect(filled.id).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u,
    );
    expect(filled.id).not.toBe(filled.groups[0]?.checklists[0]?.id);
  });
});
