import { describe, expect, it } from 'vitest';

import {
  type ChecklistFile,
  checklistCategorySchema,
  checklistFileSchema,
  checklistFormatVersion,
  checklistGroupSchema,
  checklistSchema,
} from '@/checklists.js';

const file: ChecklistFile = {
  formatVersion: 1,
  metadata: { makeAndModel: 'Trainer', registration: 'N12345' },
  groups: [
    {
      title: 'Normal',
      category: 'normal',
      checklists: [
        {
          title: 'Before takeoff',
          items: [
            { type: 'challenge', challenge: 'Mixture', response: 'RICH' },
          ],
        },
      ],
    },
  ],
};

describe('checklistFileSchema', () => {
  it('reads format version 1', () => {
    expect(checklistFormatVersion).toBe(1);
    expect(checklistFileSchema.parse(file)).toEqual(file);
  });

  it('accepts empty metadata and no groups', () => {
    const empty = { formatVersion: 1, metadata: {}, groups: [] };
    expect(checklistFileSchema.parse(empty)).toEqual(empty);
  });

  it('accepts every metadata field', () => {
    const metadata = {
      name: 'Club checklist',
      makeAndModel: 'Trainer',
      registration: 'N12345',
      description: 'Revision 2',
      manufacturer: 'Maker',
      copyright: 'Club',
    };
    expect(checklistFileSchema.parse({ ...file, metadata }).metadata).toEqual(
      metadata,
    );
  });

  it('rejects a misspelled key at each level', () => {
    expect(checklistFileSchema.safeParse({ ...file, group: [] }).success).toBe(
      false,
    );
    expect(
      checklistFileSchema.safeParse({
        ...file,
        metadata: { tailNumber: 'N12345' },
      }).success,
    ).toBe(false);
    expect(
      checklistGroupSchema.safeParse({
        title: 'Normal',
        category: 'normal',
        checklist: [],
      }).success,
    ).toBe(false);
    expect(
      checklistSchema.safeParse({ title: 'Before takeoff', item: [] }).success,
    ).toBe(false);
  });

  it('rejects another format version', () => {
    expect(
      checklistFileSchema.safeParse({ ...file, formatVersion: 2 }).success,
    ).toBe(false);
  });

  it('rejects a title of more than one line', () => {
    expect(
      checklistSchema.safeParse({ title: 'Before\ntakeoff', items: [] })
        .success,
    ).toBe(false);
  });
});

describe('checklistCategorySchema', () => {
  it('lists normal, abnormal and emergency', () => {
    expect(checklistCategorySchema.options).toEqual([
      'normal',
      'abnormal',
      'emergency',
    ]);
  });
});
