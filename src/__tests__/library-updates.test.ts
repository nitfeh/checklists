import { describe, expect, it } from 'vitest';

import {
  type Checklist,
  type ChecklistFile,
  type ChecklistItem,
  attachToLibrary,
  checklistFileSchema,
  compareChecklistFiles,
  fillChecklistIds,
  findLibraryStatus,
  mergeChecklists,
  promoteToLibrary,
  takeLibraryUpdate,
} from '@/checklists.js';

const challenge = (text: string, response?: string): ChecklistItem =>
  response === undefined
    ? { type: 'challenge', challenge: text }
    : { type: 'challenge', challenge: text, response };

// Our own items. The last two pairs are GAMA Specification No. 1's (§3.5, §4.5).
const controls = challenge('Flight Controls', 'FREE AND CORRECT');
const fuel = challenge('Fuel Selector', 'BOTH');
const mixture = challenge('Mixture', 'RICH');
const carbHeat = challenge('Carburetor Heat', 'COLD');
const seat = challenge('Seat', 'ADJUSTED AND LOCKED');

const entry: Checklist = {
  title: 'Before takeoff',
  items: [controls, fuel, mixture, carbHeat],
  id: 'before-takeoff',
  version: 1,
};

function buildLibrary(...entries: Checklist[]): ChecklistFile {
  return {
    formatVersion: 1,
    id: 'club',
    metadata: { name: 'Club checklists' },
    groups: [{ title: 'Normal', category: 'normal', checklists: entries }],
  };
}

function buildAircraft(...checklists: Checklist[]): ChecklistFile {
  return {
    formatVersion: 1,
    metadata: { makeAndModel: 'Trainer', registration: 'N12345' },
    groups: [{ title: 'Normal', category: 'normal', checklists }],
  };
}

const origin = {
  libraryId: 'club',
  entryId: 'before-takeoff',
  version: 1,
  title: entry.title,
  items: entry.items,
};

/** A copy of the entry as taken, with `items` in place of its own. */
const copy = (items: ChecklistItem[], title = entry.title): Checklist => ({
  title,
  items,
  origin,
});

const at = { groupIndex: 0, checklistIndex: 0 };

function getChecklist(file: ChecklistFile): Checklist | undefined {
  return file.groups[0]?.checklists[0];
}

describe('mergeChecklists', () => {
  const asTaken = { title: 'Before takeoff', items: [controls, fuel, mixture] };

  it('takes each side’s change where the other kept the lines', () => {
    expect(
      mergeChecklists(
        asTaken,
        { title: 'Before takeoff', items: [seat, controls, fuel, mixture] },
        { title: 'Before take-off', items: [controls, fuel, carbHeat] },
      ),
    ).toEqual({
      title: 'Before take-off',
      items: [seat, controls, fuel, carbHeat],
      clashes: [],
    });
  });

  it('takes a change both sides made alike once', () => {
    const changed = [controls, challenge('Fuel Selector', 'FULLEST')];
    expect(
      mergeChecklists(
        { title: 'A', items: [controls, fuel] },
        { title: 'A', items: changed },
        { title: 'A', items: changed },
      ),
    ).toEqual({ title: 'A', items: changed, clashes: [] });
  });

  it('keeps the kept side’s lines where both changed them, and reports the clash', () => {
    const lean = challenge('Mixture', 'LEAN');
    const idle = challenge('Mixture', 'IDLE CUTOFF');
    expect(
      mergeChecklists(
        asTaken,
        { title: 'Run-up', items: [controls, fuel, lean] },
        { title: 'Before take-off', items: [controls, fuel, idle] },
      ),
    ).toEqual({
      title: 'Run-up',
      items: [controls, fuel, lean],
      clashes: [
        {
          kind: 'title',
          asTaken: 'Before takeoff',
          kept: 'Run-up',
          offered: 'Before take-off',
        },
        {
          kind: 'items',
          index: 2,
          asTaken: [mixture],
          kept: [lean],
          offered: [idle],
        },
      ],
    });
  });

  it('calls two different lines added in one place a clash', () => {
    expect(
      mergeChecklists(
        { title: 'A', items: [controls] },
        { title: 'A', items: [seat, controls] },
        { title: 'A', items: [fuel, controls] },
      ),
    ).toEqual({
      title: 'A',
      items: [seat, controls],
      clashes: [
        {
          kind: 'items',
          index: 0,
          asTaken: [],
          kept: [seat],
          offered: [fuel],
        },
      ],
    });
  });
});

describe('findLibraryStatus', () => {
  it('passes over checklists with no origin', () => {
    expect(
      findLibraryStatus(buildAircraft({ title: 'Cruise', items: [] }), []),
    ).toEqual([]);
  });

  it('finds a checklist in step, with its local changes', () => {
    const aircraft = buildAircraft(copy([seat, ...entry.items]));
    expect(findLibraryStatus(aircraft, [buildLibrary(entry)])).toEqual([
      {
        groupIndex: 0,
        checklistIndex: 0,
        status: 'inStep',
        origin,
        localChanges: {
          titleChanged: false,
          items: [
            { kind: 'added', afterIndex: 0 },
            { kind: 'kept', beforeIndex: 0, afterIndex: 1 },
            { kind: 'kept', beforeIndex: 1, afterIndex: 2 },
            { kind: 'kept', beforeIndex: 2, afterIndex: 3 },
            { kind: 'kept', beforeIndex: 3, afterIndex: 4 },
          ],
        },
      },
    ]);
  });

  it('finds an entry changed in place and what taking it would change', () => {
    const fixed = {
      ...entry,
      items: [controls, fuel, mixture, carbHeat, seat],
    };
    const [status] = findLibraryStatus(buildAircraft(copy(entry.items)), [
      buildLibrary(fixed),
    ]);
    expect(status).toMatchObject({
      status: 'changedInPlace',
      update: {
        version: 1,
        changes: {
          titleChanged: false,
          items: [
            { kind: 'kept', beforeIndex: 0, afterIndex: 0 },
            { kind: 'kept', beforeIndex: 1, afterIndex: 1 },
            { kind: 'kept', beforeIndex: 2, afterIndex: 2 },
            { kind: 'kept', beforeIndex: 3, afterIndex: 3 },
            { kind: 'added', afterIndex: 4 },
          ],
        },
        clashes: [],
      },
    });
  });

  it('finds a newer version, an entry gone and a library not given', () => {
    const aircraft = buildAircraft(
      copy(entry.items),
      { ...copy(entry.items), origin: { ...origin, entryId: 'gone' } },
      { ...copy(entry.items), origin: { ...origin, libraryId: 'other' } },
    );
    const library = buildLibrary({ ...entry, version: 2 });
    expect(
      findLibraryStatus(aircraft, [library]).map(
        ({ checklistIndex, status }) => [checklistIndex, status],
      ),
    ).toEqual([
      [0, 'newerVersion'],
      [1, 'entryGone'],
      [2, 'libraryNotGiven'],
    ]);
  });
});

describe('takeLibraryUpdate', () => {
  const newer: Checklist = {
    title: 'Before take-off',
    items: [controls, fuel, challenge('Mixture', 'SET'), carbHeat],
    id: 'before-takeoff',
    version: 2,
  };
  const newOrigin = {
    libraryId: 'club',
    entryId: 'before-takeoff',
    version: 2,
    title: newer.title,
    items: newer.items,
  };

  it('makes a checklist with no local change the entry', () => {
    const result = takeLibraryUpdate(buildAircraft(copy(entry.items)), at, [
      buildLibrary(newer),
    ]);
    expect(result).toEqual({
      status: 'updated',
      file: buildAircraft({
        title: newer.title,
        items: newer.items,
        origin: newOrigin,
      }),
      clashes: [],
    });
  });

  it('keeps the local changes and the title the checklist chose', () => {
    const result = takeLibraryUpdate(
      buildAircraft(copy([seat, ...entry.items], 'Run-up')),
      at,
      [buildLibrary(newer)],
    );
    expect(result).toEqual({
      status: 'updated',
      file: buildAircraft({
        title: 'Run-up',
        items: [seat, ...newer.items],
        origin: newOrigin,
      }),
      clashes: [
        {
          kind: 'title',
          asTaken: 'Before takeoff',
          kept: 'Run-up',
          offered: 'Before take-off',
        },
      ],
    });
    if (result.status !== 'updated') {
      return;
    }
    const [status] = findLibraryStatus(result.file, [buildLibrary(newer)]);
    expect(status?.status).toBe('inStep');
    expect(status?.localChanges.titleChanged).toBe(true);
  });

  it('keeps the checklist’s line in a clash, which is then a local change', () => {
    const lean = challenge('Mixture', 'LEAN');
    const result = takeLibraryUpdate(
      buildAircraft(copy([controls, fuel, lean, carbHeat])),
      at,
      [buildLibrary(newer)],
    );
    expect(result).toMatchObject({
      status: 'updated',
      clashes: [
        {
          kind: 'items',
          index: 2,
          asTaken: [mixture],
          kept: [lean],
          offered: [challenge('Mixture', 'SET')],
        },
      ],
    });
    if (result.status !== 'updated') {
      return;
    }
    expect(getChecklist(result.file)?.items).toEqual([
      controls,
      fuel,
      lean,
      carbHeat,
    ]);
    const [status] = findLibraryStatus(result.file, [buildLibrary(newer)]);
    expect(status?.status).toBe('inStep');
    expect(status?.localChanges.items).toContainEqual({
      kind: 'changed',
      beforeIndex: 2,
      afterIndex: 2,
    });
  });

  it('returns the file as it was when there is nothing to take', () => {
    const aircraft = buildAircraft(copy(entry.items));
    expect(takeLibraryUpdate(aircraft, at, [buildLibrary(entry)])).toEqual({
      status: 'inStep',
      file: aircraft,
    });
    expect(takeLibraryUpdate(aircraft, at, [])).toEqual({
      status: 'libraryNotGiven',
      file: aircraft,
    });
    expect(takeLibraryUpdate(aircraft, at, [buildLibrary()])).toEqual({
      status: 'entryGone',
      file: aircraft,
    });
    expect(
      takeLibraryUpdate(aircraft, { groupIndex: 0, checklistIndex: 5 }, []),
    ).toEqual({ status: 'noOrigin' });
  });

  it('gives back the very same file when there is nothing to take', () => {
    const aircraft = buildAircraft(copy(entry.items));
    const result = takeLibraryUpdate(aircraft, at, [buildLibrary(entry)]);
    expect(result.status === 'inStep' && result.file).toBe(aircraft);
  });

  it('moves the origin for a new version that changed nothing', () => {
    const result = takeLibraryUpdate(buildAircraft(copy(entry.items)), at, [
      buildLibrary({ ...entry, version: 2 }),
    ]);
    expect(result.status === 'updated' && getChecklist(result.file)).toEqual({
      ...copy(entry.items),
      origin: { ...origin, version: 2 },
    });
  });
});

describe('promoteToLibrary', () => {
  it('carries the local changes into the entry, in place or as a new version', () => {
    const aircraft = buildAircraft(copy([seat, ...entry.items]));
    for (const newVersion of [false, true]) {
      const result = promoteToLibrary(aircraft, at, [buildLibrary(entry)], {
        newVersion,
      });
      const promoted = {
        ...entry,
        items: [seat, ...entry.items],
        version: newVersion ? 2 : 1,
      };
      expect(result).toEqual({
        status: 'promoted',
        library: buildLibrary(promoted),
        file: buildAircraft({
          title: entry.title,
          items: promoted.items,
          origin: {
            ...origin,
            version: promoted.version,
            items: promoted.items,
          },
        }),
        clashes: [],
      });
      if (result.status === 'promoted') {
        expect(findLibraryStatus(result.file, [result.library])).toMatchObject([
          { status: 'inStep', localChanges: { titleChanged: false } },
        ]);
      }
    }
  });

  it('keeps what the entry changed since, and its own line in a clash', () => {
    const lean = challenge('Mixture', 'LEAN');
    const set = challenge('Mixture', 'SET');
    const moved = { ...entry, items: [controls, fuel, set, carbHeat, seat] };
    const result = promoteToLibrary(
      buildAircraft(copy([controls, lean, carbHeat])),
      at,
      [buildLibrary(moved)],
      { newVersion: true },
    );
    expect(result).toMatchObject({
      status: 'promoted',
      clashes: [
        {
          kind: 'items',
          asTaken: [fuel, mixture],
          kept: [fuel, set],
          offered: [lean],
        },
      ],
    });
    if (result.status !== 'promoted') {
      return;
    }
    expect(result.library.groups[0]?.checklists[0]).toEqual({
      ...moved,
      version: 2,
    });
    expect(getChecklist(result.file)?.items).toEqual([
      controls,
      lean,
      carbHeat,
      seat,
    ]);
    expect(getChecklist(result.file)?.origin).toMatchObject({ version: 2 });
  });

  it('says why nothing was promoted', () => {
    const aircraft = buildAircraft(copy(entry.items));
    expect(promoteToLibrary(aircraft, at, [], { newVersion: false })).toEqual({
      status: 'libraryNotGiven',
    });
    expect(
      promoteToLibrary(aircraft, at, [buildLibrary()], { newVersion: false }),
    ).toEqual({ status: 'entryGone' });
    expect(
      promoteToLibrary(buildAircraft(), at, [], { newVersion: false }),
    ).toEqual({ status: 'noOrigin' });
  });
});

describe('attachToLibrary', () => {
  it('ties a copy to an entry, and what differs becomes its local changes', () => {
    const aircraft = buildAircraft({
      title: 'Before takeoff',
      items: [seat, ...entry.items],
    });
    const result = attachToLibrary(
      aircraft,
      at,
      buildLibrary(entry),
      'before-takeoff',
    );
    expect(result).toEqual({
      status: 'attached',
      file: buildAircraft(copy([seat, ...entry.items])),
    });
    if (result.status === 'attached') {
      expect(checklistFileSchema.parse(result.file)).toEqual(result.file);
    }
  });

  it('says why nothing was attached', () => {
    const aircraft = buildAircraft({ title: 'Cruise', items: [] });
    const { id: _id, ...noId } = buildLibrary(entry);
    expect(attachToLibrary(aircraft, at, noId, 'before-takeoff')).toEqual({
      status: 'libraryHasNoId',
    });
    expect(
      attachToLibrary(aircraft, at, buildLibrary(entry), 'cruise'),
    ).toEqual({ status: 'entryNotFound' });
    expect(
      attachToLibrary(
        aircraft,
        { groupIndex: 1, checklistIndex: 0 },
        buildLibrary(entry),
        'before-takeoff',
      ),
    ).toEqual({ status: 'noChecklist' });
  });

  it('attaches again to a library that arrives with no ids, matched by title', () => {
    const arrived: ChecklistFile = {
      formatVersion: 1,
      metadata: {},
      groups: [
        {
          title: 'Normal',
          category: 'normal',
          checklists: [{ title: 'BEFORE TAKEOFF', items: entry.items }],
        },
      ],
    };
    const library = fillChecklistIds(arrived);
    let aircraft = buildAircraft({
      ...copy([seat, ...entry.items]),
      origin: { ...origin, libraryId: 'old-library' },
    });

    for (const group of compareChecklistFiles(library, aircraft).groups) {
      if (group.kind !== 'matched') {
        continue;
      }
      for (const checklist of group.checklists) {
        const entryId =
          checklist.kind === 'matched'
            ? library.groups[group.beforeIndex]?.checklists[
                checklist.beforeIndex
              ]?.id
            : undefined;
        const result =
          checklist.kind === 'matched' && entryId !== undefined
            ? attachToLibrary(
                aircraft,
                {
                  groupIndex: group.afterIndex,
                  checklistIndex: checklist.afterIndex,
                },
                library,
                entryId,
              )
            : undefined;
        if (result?.status === 'attached') {
          aircraft = result.file;
        }
      }
    }

    const [status] = findLibraryStatus(aircraft, [library]);
    expect(status).toMatchObject({
      status: 'inStep',
      origin: { libraryId: library.id, title: 'BEFORE TAKEOFF', version: 1 },
      localChanges: { titleChanged: true },
    });
    expect(
      status?.localChanges.items.filter(({ kind }) => kind !== 'kept'),
    ).toEqual([{ kind: 'added', afterIndex: 0 }]);
  });
});

describe('libraries in layers', () => {
  it('carries a change from a base library through a club library to an aircraft', () => {
    const fullest = challenge('Fuel Selector', 'FULLEST');
    const base = { ...buildLibrary(entry), id: 'base' };
    const clubEntry: Checklist = {
      ...entry,
      id: 'club-before-takeoff',
      items: [...entry.items, seat],
      origin: { ...origin, libraryId: 'base' },
    };
    const club = buildLibrary(clubEntry);
    const aircraft = buildAircraft({
      title: entry.title,
      items: clubEntry.items,
      origin: {
        libraryId: 'club',
        entryId: 'club-before-takeoff',
        version: 1,
        title: entry.title,
        items: clubEntry.items,
      },
    });

    const fixedBase = {
      ...base,
      groups: [
        {
          title: 'Normal',
          category: 'normal' as const,
          checklists: [
            { ...entry, items: [controls, fullest, mixture, carbHeat] },
          ],
        },
      ],
    };
    const clubTook = takeLibraryUpdate(club, at, [fixedBase]);
    expect(clubTook).toMatchObject({ status: 'updated', clashes: [] });
    if (clubTook.status !== 'updated') {
      return;
    }
    const raised = {
      ...clubTook.file,
      groups: clubTook.file.groups.map((group) => ({
        ...group,
        checklists: group.checklists.map((checklist) => ({
          ...checklist,
          version: 2,
        })),
      })),
    };

    expect(findLibraryStatus(aircraft, [raised])).toMatchObject([
      { status: 'newerVersion' },
    ]);
    const aircraftTook = takeLibraryUpdate(aircraft, at, [raised]);
    expect(
      aircraftTook.status === 'updated' &&
        getChecklist(aircraftTook.file)?.items,
    ).toEqual([controls, fullest, mixture, carbHeat, seat]);
  });
});
