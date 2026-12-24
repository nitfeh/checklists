import { describe, expect, it } from 'vitest';

import {
  Category,
  type ChecklistFile,
  ItemType,
  categorySchema,
  checklistFileSchema,
  checklistFormatVersion,
  checklistGroupSchema,
  checklistSchema,
  writeNclFile,
} from '@/checklists.js';

const file: ChecklistFile = {
  formatVersion: 1,
  metadata: { makeAndModel: 'Trainer', registration: 'N12345' },
  groups: [
    {
      title: 'Normal',
      category: Category.Normal,
      checklists: [
        {
          title: 'Before takeoff',
          items: [
            {
              type: ItemType.Challenge,
              challenge: 'Mixture',
              response: 'RICH',
            },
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

  it('reads and writes every category and item type by the name a saved file has', () => {
    const items = [
      '{"type":"challenge","challenge":"Mixture","response":"RICH"}',
      ...['title', 'text', 'note', 'caution', 'warning'].map(
        (type) => `{"type":"${type}","text":"A"}`,
      ),
      '{"type":"blank"}',
    ];
    const groups = ['normal', 'abnormal', 'emergency'].map(
      (category) =>
        `{"title":"A","category":"${category}","checklists":[{"title":"B","items":[${items.join(',')}]}]}`,
    );
    const saved = `{"formatVersion":1,"metadata":{},"groups":[${groups.join(',')}]}`;

    const read = checklistFileSchema.parse(JSON.parse(saved));
    expect(read.groups.map(({ category }) => category)).toEqual(
      Object.values(Category),
    );
    expect(
      read.groups[0]?.checklists[0]?.items.map(({ type }) => type),
    ).toEqual(Object.values(ItemType));
    expect(new TextDecoder().decode(writeNclFile(read, 'a').bytes)).toBe(saved);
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

describe('ids, versions and origins', () => {
  const origin = {
    libraryId: 'club',
    entryId: '0b1c2d3e-4f50-4617-8899-aabbccddeeff',
    version: 2,
    title: 'Before takeoff',
    items: [{ type: 'challenge', challenge: 'Mixture', response: 'RICH' }],
  };

  it('accepts a file id, and a checklist with an id, a version and an origin', () => {
    const shared = {
      ...file,
      id: 'club',
      groups: [
        {
          title: 'Normal',
          category: 'normal',
          checklists: [
            {
              title: 'Before takeoff',
              items: [],
              id: 'b-1',
              version: 3,
              origin,
            },
          ],
        },
      ],
    };
    expect(checklistFileSchema.parse(shared)).toEqual(shared);
  });

  it('takes 1 to 64 letters, digits, - and _ for an id', () => {
    for (const id of ['a', 'A_b-9', 'x'.repeat(64)]) {
      expect(checklistFileSchema.safeParse({ ...file, id }).success).toBe(true);
    }
    for (const id of ['', 'x'.repeat(65), 'a b', 'a.b', 'café']) {
      expect(checklistFileSchema.safeParse({ ...file, id }).success).toBe(
        false,
      );
    }
  });

  it('wants an id and a version together, the version from 1', () => {
    const checklist = { title: 'Before takeoff', items: [] };
    expect(checklistSchema.safeParse({ ...checklist, id: 'b' }).success).toBe(
      false,
    );
    expect(
      checklistSchema.safeParse({ ...checklist, version: 1 }).success,
    ).toBe(false);
    expect(
      checklistSchema.safeParse({ ...checklist, id: 'b', version: 0 }).success,
    ).toBe(false);
    expect(
      checklistSchema.safeParse({ ...checklist, id: 'b', version: 1.5 })
        .success,
    ).toBe(false);
  });

  it('rejects an origin with a key missing or misspelled', () => {
    const checklist = { title: 'Before takeoff', items: [] };
    const { version: _version, ...noVersion } = origin;
    for (const broken of [noVersion, { ...origin, entry: 'b' }]) {
      expect(
        checklistSchema.safeParse({ ...checklist, origin: broken }).success,
      ).toBe(false);
    }
  });
});

describe('categorySchema', () => {
  it('lists normal, abnormal and emergency', () => {
    expect(categorySchema.options).toEqual(['normal', 'abnormal', 'emergency']);
  });
});
