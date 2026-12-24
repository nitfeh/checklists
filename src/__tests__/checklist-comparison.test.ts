import { describe, expect, it } from 'vitest';

import {
  Category,
  ChangeKind,
  type ChecklistFile,
  type ChecklistItem,
  type ItemChange,
  ItemType,
  areItemsEqual,
  compareChecklistFiles,
  compareChecklists,
  compareItems,
  hasChecklistChanges,
} from '@/checklists.js';

// GAMA Specification No. 1, §3.5 and §4.5.
const mixture: ChecklistItem = {
  type: ItemType.Challenge,
  challenge: 'Mixture',
  response: 'RICH',
};
const carbHeat: ChecklistItem = {
  type: ItemType.Challenge,
  challenge: 'Carburetor Heat',
  response: 'COLD',
};
const battery: ChecklistItem = {
  type: ItemType.Challenge,
  challenge: 'Battery Switch',
  response: 'OFF',
};
const generator: ChecklistItem = {
  type: ItemType.Challenge,
  challenge: 'Generator',
  response: 'OFF',
};
const note: ChecklistItem = { type: ItemType.Note, text: 'Check the placard.' };

describe('areItemsEqual', () => {
  it('compares type, words and layout, whatever the key order', () => {
    expect(
      areItemsEqual(mixture, {
        response: 'RICH',
        challenge: 'Mixture',
        type: ItemType.Challenge,
      }),
    ).toBe(true);
    expect(areItemsEqual(mixture, { ...mixture, indent: 1 })).toBe(false);
    expect(areItemsEqual(mixture, { ...mixture, memory: true })).toBe(false);
    expect(
      areItemsEqual(
        { type: ItemType.Note, text: 'A' },
        { type: ItemType.Caution, text: 'A' },
      ),
    ).toBe(false);
  });
});

describe('compareItems', () => {
  it('keeps every item of two equal lists', () => {
    expect(compareItems([mixture, carbHeat], [mixture, carbHeat])).toEqual([
      { kind: ChangeKind.Kept, beforeIndex: 0, afterIndex: 0 },
      { kind: ChangeKind.Kept, beforeIndex: 1, afterIndex: 1 },
    ]);
  });

  it('finds an item added, one removed and one reworded', () => {
    expect(
      compareItems(
        [mixture, carbHeat, battery],
        [{ ...mixture, response: 'LEAN' }, carbHeat, note, battery],
      ),
    ).toEqual([
      { kind: ChangeKind.Changed, beforeIndex: 0, afterIndex: 0 },
      { kind: ChangeKind.Kept, beforeIndex: 1, afterIndex: 1 },
      { kind: ChangeKind.Added, afterIndex: 2 },
      { kind: ChangeKind.Kept, beforeIndex: 2, afterIndex: 3 },
    ]);
    expect(
      compareItems([mixture, note, carbHeat], [mixture, carbHeat]),
    ).toEqual([
      { kind: ChangeKind.Kept, beforeIndex: 0, afterIndex: 0 },
      { kind: ChangeKind.Removed, beforeIndex: 1 },
      { kind: ChangeKind.Kept, beforeIndex: 2, afterIndex: 1 },
    ]);
  });

  it('pairs only items of one type as changed', () => {
    expect(
      compareItems(
        [battery, mixture],
        [battery, note, { ...mixture, response: 'IDLE CUTOFF' }],
      ),
    ).toEqual([
      { kind: ChangeKind.Kept, beforeIndex: 0, afterIndex: 0 },
      { kind: ChangeKind.Added, afterIndex: 1 },
      { kind: ChangeKind.Changed, beforeIndex: 1, afterIndex: 2 },
    ]);
  });

  it('finds a move as a removal and an addition', () => {
    expect(
      compareItems(
        [battery, generator, mixture],
        [generator, mixture, battery],
      ),
    ).toEqual([
      { kind: ChangeKind.Removed, beforeIndex: 0 },
      { kind: ChangeKind.Kept, beforeIndex: 1, afterIndex: 0 },
      { kind: ChangeKind.Kept, beforeIndex: 2, afterIndex: 1 },
      { kind: ChangeKind.Added, afterIndex: 2 },
    ]);
  });

  it('compares with an empty side', () => {
    expect(compareItems([], [])).toEqual([]);
    expect(compareItems([], [mixture])).toEqual([
      { kind: ChangeKind.Added, afterIndex: 0 },
    ]);
    expect(compareItems([mixture], [])).toEqual([
      { kind: ChangeKind.Removed, beforeIndex: 0 },
    ]);
  });

  it('rebuilds the second list from 2,000 seeded pairs, each index once and in order', () => {
    const random = buildRandom(10);
    const pieces: ChecklistItem[] = [
      mixture,
      carbHeat,
      battery,
      generator,
      note,
      { ...mixture, response: 'LEAN' },
      { type: ItemType.Blank },
      { type: ItemType.Caution, text: 'Check the placard.' },
      { type: ItemType.Challenge, challenge: 'المولد', response: 'مغلق' },
      { type: ItemType.Challenge, challenge: 'المولد', response: 'مُغلق' },
    ];
    const buildList = () =>
      Array.from(
        { length: Math.floor(random() * 9) },
        () => pieces[Math.floor(random() * pieces.length)] ?? mixture,
      );

    for (let run = 0; run < 2000; run += 1) {
      const before = buildList();
      const after = buildList();
      const changes = compareItems(before, after);
      expect(rebuild(before, after, changes)).toEqual(after);
      expect(beforeIndexes(changes)).toEqual(before.map((_, index) => index));
      expect(afterIndexes(changes)).toEqual(after.map((_, index) => index));
      const keptCount = changes.filter(
        ({ kind }) => kind === ChangeKind.Kept,
      ).length;
      expect(keptCount).toBe(countCommon(before, after));
      for (const change of changes) {
        if (change.kind === ChangeKind.Changed) {
          expect(before[change.beforeIndex]?.type).toBe(
            after[change.afterIndex]?.type,
          );
        }
      }
    }
  });
});

describe('compareChecklists', () => {
  it('compares the title exactly and the items', () => {
    const comparison = compareChecklists(
      { title: 'Before takeoff', items: [mixture] },
      { title: 'Before Takeoff', items: [mixture] },
    );
    expect(comparison).toEqual({
      titleChanged: true,
      items: [{ kind: ChangeKind.Kept, beforeIndex: 0, afterIndex: 0 }],
    });
    expect(hasChecklistChanges(comparison)).toBe(true);
    expect(
      hasChecklistChanges(
        compareChecklists(
          { title: 'Shutdown', items: [mixture] },
          { title: 'Shutdown', items: [mixture] },
        ),
      ),
    ).toBe(false);
  });
});

describe('compareChecklistFiles', () => {
  const before: ChecklistFile = {
    formatVersion: 1,
    metadata: { makeAndModel: 'Trainer', registration: 'N12345' },
    groups: [
      {
        title: 'Normal',
        category: Category.Normal,
        checklists: [
          { title: 'Before takeoff', items: [mixture, carbHeat] },
          { title: 'Shutdown', items: [mixture] },
        ],
      },
      {
        title: 'Emergency',
        category: Category.Emergency,
        checklists: [{ title: 'Electrical fire', items: [battery, generator] }],
      },
    ],
  };

  it('matches groups and checklists by title, whatever its case', () => {
    const after: ChecklistFile = {
      formatVersion: 1,
      id: 'trainer-n54321',
      metadata: { makeAndModel: 'Trainer', registration: 'N54321' },
      groups: [
        {
          title: 'NORMAL',
          category: Category.Normal,
          checklists: [
            { title: 'Cruise', items: [mixture] },
            { title: 'before takeoff', items: [mixture, carbHeat] },
          ],
        },
        {
          title: 'Abnormal',
          category: Category.Abnormal,
          checklists: [],
        },
      ],
    };
    expect(compareChecklistFiles(before, after)).toEqual({
      metadataChanged: ['registration'],
      groups: [
        {
          kind: ChangeKind.Matched,
          beforeIndex: 0,
          afterIndex: 0,
          titleChanged: true,
          categoryChanged: false,
          checklists: [
            { kind: ChangeKind.Added, afterIndex: 0 },
            {
              kind: ChangeKind.Matched,
              beforeIndex: 0,
              afterIndex: 1,
              comparison: {
                titleChanged: true,
                items: [
                  { kind: ChangeKind.Kept, beforeIndex: 0, afterIndex: 0 },
                  { kind: ChangeKind.Kept, beforeIndex: 1, afterIndex: 1 },
                ],
              },
            },
            { kind: ChangeKind.Removed, beforeIndex: 1 },
          ],
        },
        { kind: ChangeKind.Added, afterIndex: 1 },
        { kind: ChangeKind.Removed, beforeIndex: 1 },
      ],
    });
  });

  it('matches titles that differ only by marks, a hamza or a tatweel', () => {
    const build = (group: string, checklist: string): ChecklistFile => ({
      formatVersion: 1,
      metadata: {},
      groups: [
        {
          title: group,
          category: Category.Normal,
          checklists: [{ title: checklist, items: [mixture] }],
        },
      ],
    });
    expect(
      compareChecklistFiles(
        build('الإجراءات', 'تشغيل المحرك'),
        build('الاجراءات', 'تشغيل المحرّك'),
      ).groups,
    ).toEqual([
      {
        kind: ChangeKind.Matched,
        beforeIndex: 0,
        afterIndex: 0,
        titleChanged: true,
        categoryChanged: false,
        checklists: [
          {
            kind: ChangeKind.Matched,
            beforeIndex: 0,
            afterIndex: 0,
            comparison: {
              titleChanged: true,
              items: [{ kind: ChangeKind.Kept, beforeIndex: 0, afterIndex: 0 }],
            },
          },
        ],
      },
    ]);
  });

  it('matches checklists that share a title in order', () => {
    const shared: ChecklistFile = {
      formatVersion: 1,
      metadata: {},
      groups: [
        {
          title: 'Normal',
          category: Category.Normal,
          checklists: [
            { title: 'Cruise', items: [mixture] },
            { title: 'Cruise', items: [carbHeat] },
          ],
        },
      ],
    };
    const [group] = compareChecklistFiles(shared, shared).groups;
    expect(group?.kind === ChangeKind.Matched && group.checklists).toEqual([
      {
        kind: ChangeKind.Matched,
        beforeIndex: 0,
        afterIndex: 0,
        comparison: {
          titleChanged: false,
          items: [{ kind: ChangeKind.Kept, beforeIndex: 0, afterIndex: 0 }],
        },
      },
      {
        kind: ChangeKind.Matched,
        beforeIndex: 1,
        afterIndex: 1,
        comparison: {
          titleChanged: false,
          items: [{ kind: ChangeKind.Kept, beforeIndex: 0, afterIndex: 0 }],
        },
      },
    ]);
  });
});

function rebuild(
  before: readonly ChecklistItem[],
  after: readonly ChecklistItem[],
  changes: readonly ItemChange[],
): ChecklistItem[] {
  const rebuilt: ChecklistItem[] = [];
  for (const change of changes) {
    if (change.kind === ChangeKind.Kept) {
      const item = before[change.beforeIndex];
      if (item !== undefined) {
        rebuilt.push(item);
      }
    } else if (change.kind !== ChangeKind.Removed) {
      const item = after[change.afterIndex];
      if (item !== undefined) {
        rebuilt.push(item);
      }
    }
  }
  return rebuilt;
}

function beforeIndexes(changes: readonly ItemChange[]): number[] {
  return changes.flatMap((change) =>
    change.kind === ChangeKind.Added ? [] : [change.beforeIndex],
  );
}

function afterIndexes(changes: readonly ItemChange[]): number[] {
  return changes.flatMap((change) =>
    change.kind === ChangeKind.Removed ? [] : [change.afterIndex],
  );
}

/** The longest common run, worked out by trying every subsequence of the shorter list. */
function countCommon(
  before: readonly ChecklistItem[],
  after: readonly ChecklistItem[],
): number {
  let best = 0;
  for (let mask = 0; mask < 1 << before.length; mask += 1) {
    const picked = before.filter((_, index) => (mask & (1 << index)) !== 0);
    if (picked.length > best && isSubsequence(picked, after)) {
      best = picked.length;
    }
  }
  return best;
}

function isSubsequence(
  picked: readonly ChecklistItem[],
  list: readonly ChecklistItem[],
): boolean {
  let next = 0;
  for (const item of list) {
    const wanted = picked[next];
    if (wanted !== undefined && areItemsEqual(wanted, item)) {
      next += 1;
    }
  }
  return next === picked.length;
}

function buildRandom(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 1_103_515_245 + 12_345) % 2_147_483_648;
    return state / 2_147_483_648;
  };
}
