import { describe, expect, it } from 'vitest';

import {
  type ChecklistFile,
  type ChecklistGroup,
  type ChecklistItem,
  completionPhrasePreset,
  findGuidanceCautions,
  guidanceCautionSources,
  guidanceSettingsSchema,
  memoryItemPresets,
  phasePresets,
  statuslessResponsePreset,
} from '@/checklists.js';

// The phases of flight are those of the FAA's Airplane Flying Handbook, p. 1-15.
const handbookPhases = [
  'Preflight inspection',
  'Before engine start',
  'Engine starting',
  'Before taxiing',
  'Before takeoff',
  'After takeoff',
  'Cruise',
  'Descent',
  'Before landing',
  'After landing',
  'Engine shutdown and securing',
];

const mixture: ChecklistItem = {
  type: 'challenge',
  challenge: 'Mixture',
  response: 'RICH',
};

function buildFile(...groups: ChecklistGroup[]): ChecklistFile {
  return { formatVersion: 1, metadata: {}, groups };
}

function buildGroup(
  titles: string[],
  category: ChecklistGroup['category'] = 'normal',
): ChecklistGroup {
  return {
    title: category === 'normal' ? 'Normal' : 'Emergency',
    category,
    checklists: titles.map((title) => ({ title, items: [mixture] })),
  };
}

/** A file with one normal checklist. */
function buildList(items: ChecklistItem[]): ChecklistFile {
  return buildFile({
    title: 'Normal',
    category: 'normal',
    checklists: [{ title: 'List', items }],
  });
}

const at = (itemIndex: number) => ({
  groupIndex: 0,
  checklistIndex: 0,
  itemIndex,
});

describe('findGuidanceCautions', () => {
  it('finds nothing in a plain checklist with no settings', () => {
    expect(
      findGuidanceCautions(
        buildList([mixture, { type: 'challenge', challenge: 'Flaps' }]),
      ),
    ).toEqual([]);
  });

  describe('statuslessResponse', () => {
    const settings = { statuslessResponses: statuslessResponsePreset.value };

    it('finds a response that is only statusless words, in any case', () => {
      const responses = [
        'AS REQUIRED',
        'Checked.',
        'CHECKED & SET',
        'checked and set',
        'Set / Tested',
      ];
      const file = buildList(
        responses.map((response) => ({
          type: 'challenge',
          challenge: 'Altimeter',
          response,
        })),
      );
      expect(findGuidanceCautions(file, settings)).toEqual(
        responses.map((_, index) => ({
          code: 'statuslessResponse',
          ...at(index),
        })),
      );
    });

    it('finds the words whatever their marks, hamzas and tatweel', () => {
      const file = buildList([
        { type: 'challenge', challenge: 'الوقود', response: 'تمّ الفحص' },
        { type: 'challenge', challenge: 'الزيت', response: 'تم الفحـص.' },
        { type: 'challenge', challenge: 'البطارية', response: 'ﺗﻢ ﺍﻟﻔﺤﺺ' },
        { type: 'challenge', challenge: 'القلابات', response: 'تم الفحص ٣٠' },
      ]);
      expect(
        findGuidanceCautions(file, {
          statuslessResponses: ['تم الفحص'],
        }).filter(({ code }) => code === 'statuslessResponse'),
      ).toEqual(
        [0, 1, 2].map((index) => ({
          code: 'statuslessResponse',
          ...at(index),
        })),
      );
    });

    it('passes a response that states a value, and a challenge with none', () => {
      const file = buildList([
        { type: 'challenge', challenge: 'Altimeter', response: 'SET 29.92' },
        { type: 'challenge', challenge: 'Flaps', response: 'UP' },
        { type: 'challenge', challenge: 'Takeoff briefing' },
      ]);
      expect(findGuidanceCautions(file, settings)).toEqual([]);
    });

    it('runs only when the words are given', () => {
      const file = buildList([
        { type: 'challenge', challenge: 'Altimeter', response: 'SET' },
      ]);
      expect(findGuidanceCautions(file)).toEqual([]);
    });
  });

  describe('longChecklist', () => {
    it('finds a checklist with more challenges than the most, counting challenges only', () => {
      const items: ChecklistItem[] = [
        mixture,
        { type: 'note', text: 'Check the placard.' },
        { type: 'blank' },
        mixture,
        mixture,
      ];
      expect(findGuidanceCautions(buildList(items), { maxChecks: 2 })).toEqual([
        {
          code: 'longChecklist',
          groupIndex: 0,
          checklistIndex: 0,
          checkCount: 3,
        },
      ]);
      expect(findGuidanceCautions(buildList(items), { maxChecks: 3 })).toEqual(
        [],
      );
    });
  });

  describe('noCompletionLine', () => {
    const settings = { completionPhrases: completionPhrasePreset.value };

    it('passes a last line with a phrase in any item type, whatever its case', () => {
      const lasts: ChecklistItem[] = [
        {
          type: 'challenge',
          challenge: 'Before takeoff checklist',
          response: 'COMPLETE',
        },
        { type: 'text', text: 'Checklist completed' },
        { type: 'title', text: 'End of drill' },
      ];
      for (const last of lasts) {
        expect(
          findGuidanceCautions(
            buildList([mixture, last, { type: 'blank' }]),
            settings,
          ),
        ).toEqual([]);
      }
    });

    it('passes a phrase whatever its marks, and finds it only as whole words', () => {
      const arabic = { completionPhrases: ['اكتملت'] };
      const build = (text: string) =>
        buildList([mixture, { type: 'text', text }]);
      expect(findGuidanceCautions(build('اكتملتْ القائمة'), arabic)).toEqual([]);
      expect(findGuidanceCautions(build('القائمة: اكتمـلت'), arabic)).toEqual(
        [],
      );
      expect(findGuidanceCautions(build('مااكتملت'), arabic)).toEqual([
        { code: 'noCompletionLine', groupIndex: 0, checklistIndex: 0 },
      ]);
    });

    it('finds a last line without one, matching whole words only', () => {
      for (const last of [
        mixture,
        { type: 'text', text: 'Incomplete' } as const,
        { type: 'text', text: 'End of the drill' } as const,
      ]) {
        expect(findGuidanceCautions(buildList([last]), settings)).toEqual([
          { code: 'noCompletionLine', groupIndex: 0, checklistIndex: 0 },
        ]);
      }
    });

    it('leaves an empty checklist to findChecklistProblems', () => {
      expect(findGuidanceCautions(buildList([]), settings)).toEqual([]);
      expect(
        findGuidanceCautions(buildList([{ type: 'blank' }]), settings),
      ).toEqual([]);
    });
  });

  describe('missingPhase', () => {
    const handbook = { phases: phasePresets.airplaneFlyingHandbook.value };
    const regulation = { phases: phasePresets.cfr91_503.value };

    it("finds no phase missing from the handbook's own list", () => {
      expect(
        findGuidanceCautions(buildFile(buildGroup(handbookPhases)), handbook),
      ).toEqual([]);
    });

    it('finds each phase with no checklist, in the order of the phases', () => {
      expect(
        findGuidanceCautions(
          buildFile(buildGroup(['Before take-off', 'Cruise'])),
          handbook,
        ).map((caution) => caution.code === 'missingPhase' && caution.phaseId),
      ).toEqual([
        'preflightInspection',
        'beforeEngineStart',
        'engineStarting',
        'beforeTaxiing',
        'afterTakeoff',
        'descent',
        'beforeLanding',
        'afterLanding',
        'engineShutdownAndSecuring',
      ]);
    });

    it('finds a phase in a title whatever its marks and hamzas', () => {
      const phases = [
        {
          id: 'beforeTakeoff',
          category: 'normal' as const,
          titles: ['قبل الإقلاع'],
        },
        {
          id: 'cruise',
          category: 'normal' as const,
          titles: ['الطيران المستوي'],
        },
      ];
      expect(
        findGuidanceCautions(buildFile(buildGroup(['قبلَ الاقلاع'])), {
          phases,
        }),
      ).toEqual([{ code: 'missingPhase', phaseId: 'cruise' }]);
    });

    it('counts a checklist for the phase whose title it holds at most length', () => {
      const phases = findGuidanceCautions(
        buildFile(buildGroup(['Before engine start', 'After landing'])),
        handbook,
      ).map((caution) => caution.code === 'missingPhase' && caution.phaseId);
      expect(phases).toContain('engineStarting');
      expect(phases).toContain('beforeLanding');
      expect(phases).not.toContain('beforeEngineStart');
      expect(phases).not.toContain('afterLanding');
    });

    it('takes any emergency checklist for the regulation, and a normal one only in a normal group', () => {
      const normal = buildGroup([
        'Before start',
        'Run-up',
        'Cruise',
        'Landing',
        'After landing',
        'Shut down',
      ]);
      expect(
        findGuidanceCautions(
          buildFile(normal, buildGroup(['Engine fire'], 'emergency')),
          regulation,
        ),
      ).toEqual([]);
      expect(findGuidanceCautions(buildFile(normal), regulation)).toEqual([
        { code: 'missingPhase', phaseId: 'emergencies' },
      ]);
      expect(
        findGuidanceCautions(buildFile(buildGroup(['Cruise'], 'emergency')), {
          phases: [{ id: 'cruise', category: 'normal', titles: ['cruise'] }],
        }),
      ).toEqual([{ code: 'missingPhase', phaseId: 'cruise' }]);
    });
  });

  describe('memory items', () => {
    const memory = (challenge: string): ChecklistItem => ({
      type: 'challenge',
      challenge,
      response: 'OFF',
      memory: true,
    });

    it('finds more memory items than the most', () => {
      const file = buildList([
        memory('Mixture'),
        memory('Fuel'),
        memory('Master'),
      ]);
      expect(
        findGuidanceCautions(file, {
          maxMemoryItems: memoryItemPresets.ac120_71b.value,
        }),
      ).toEqual([
        {
          code: 'tooManyMemoryItems',
          groupIndex: 0,
          checklistIndex: 0,
          memoryItemCount: 3,
        },
      ]);
      expect(
        findGuidanceCautions(file, {
          maxMemoryItems: memoryItemPresets.cap676.value,
        }),
      ).toEqual([]);
    });

    it('finds the first memory item after a challenge that is not one', () => {
      expect(
        findGuidanceCautions(
          buildList([
            { type: 'warning', text: 'Land as soon as possible.' },
            memory('Mixture'),
            mixture,
            memory('Fuel'),
            memory('Master'),
          ]),
        ),
      ).toEqual([{ code: 'memoryItemsNotFirst', ...at(3) }]);
    });
  });

  describe('spelled differently', () => {
    it('finds a challenge and a response written two ways across checklists', () => {
      const file = buildFile({
        title: 'Normal',
        category: 'normal',
        checklists: [
          {
            title: 'Before takeoff',
            items: [
              { type: 'challenge', challenge: 'Fuel pump', response: 'ON' },
              { type: 'challenge', challenge: 'Carb heat', response: 'COLD' },
            ],
          },
          {
            title: 'Before landing',
            items: [
              { type: 'challenge', challenge: 'FUEL PUMP', response: 'On' },
              { type: 'challenge', challenge: 'Fuel-pump', response: 'ON' },
              { type: 'challenge', challenge: 'Carb heat', response: 'HOT' },
            ],
          },
        ],
      });
      const location = (checklistIndex: number, itemIndex: number) => ({
        groupIndex: 0,
        checklistIndex,
        itemIndex,
      });
      expect(findGuidanceCautions(file)).toEqual([
        {
          code: 'challengeSpelledDifferently',
          spellings: [
            { text: 'Fuel pump', items: [location(0, 0)] },
            { text: 'FUEL PUMP', items: [location(1, 0)] },
            { text: 'Fuel-pump', items: [location(1, 1)] },
          ],
        },
        {
          code: 'responseSpelledDifferently',
          spellings: [
            { text: 'ON', items: [location(0, 0), location(1, 1)] },
            { text: 'On', items: [location(1, 0)] },
          ],
        },
      ]);
    });
  });

  it('finds one word written with and without its marks, and one number in two kinds of digits', () => {
    const file = buildList([
      { type: 'challenge', challenge: 'المولد', response: 'مغلق' },
      { type: 'challenge', challenge: 'المولِّد', response: 'مُغلق' },
      { type: 'challenge', challenge: 'القلابات', response: '٣٠' },
      { type: 'challenge', challenge: 'القلابات', response: '30' },
    ]);
    expect(findGuidanceCautions(file)).toEqual([
      {
        code: 'challengeSpelledDifferently',
        spellings: [
          { text: 'المولد', items: [at(0)] },
          { text: 'المولِّد', items: [at(1)] },
        ],
      },
      {
        code: 'responseSpelledDifferently',
        spellings: [
          { text: 'مغلق', items: [at(0)] },
          { text: 'مُغلق', items: [at(1)] },
        ],
      },
      {
        code: 'responseSpelledDifferently',
        spellings: [
          { text: '٣٠', items: [at(2)] },
          { text: '30', items: [at(3)] },
        ],
      },
    ]);
  });

  describe('cautionAfterAction', () => {
    const caution: ChecklistItem = { type: 'caution', text: 'Hot surface.' };
    const warning: ChecklistItem = { type: 'warning', text: 'Land now.' };

    it('finds a caution indented under the challenge before it', () => {
      expect(
        findGuidanceCautions(
          buildList([
            mixture,
            { ...caution, indent: 1 },
            mixture,
            { type: 'challenge', challenge: 'Flaps', indent: 1 },
            { ...warning, indent: 1 },
            mixture,
          ]),
        ),
      ).toEqual([{ code: 'cautionAfterAction', ...at(1), actionIndex: 0 }]);
    });

    it('finds cautions and warnings after the last challenge', () => {
      expect(
        findGuidanceCautions(
          buildList([caution, mixture, { type: 'blank' }, warning, caution]),
        ),
      ).toEqual([
        { code: 'cautionAfterAction', ...at(3), actionIndex: 1 },
        { code: 'cautionAfterAction', ...at(4), actionIndex: 1 },
      ]);
    });

    it('passes a caution before its action, and one followed by a note at the end', () => {
      expect(
        findGuidanceCautions(
          buildList([
            warning,
            mixture,
            caution,
            mixture,
            caution,
            { type: 'note', text: 'Then land.' },
          ]),
        ),
      ).toEqual([]);
    });
  });

  it('gives file-wide cautions first, then each checklist in order', () => {
    const file = buildFile(
      {
        title: 'Normal',
        category: 'normal',
        checklists: [
          {
            title: 'Cruise',
            items: [
              { type: 'challenge', challenge: 'Altimeter', response: 'SET' },
              mixture,
            ],
          },
        ],
      },
      {
        title: 'Emergency',
        category: 'emergency',
        checklists: [
          {
            title: 'Engine fire',
            items: [{ ...mixture, challenge: 'MIXTURE' }],
          },
        ],
      },
    );
    expect(
      findGuidanceCautions(file, {
        statuslessResponses: statuslessResponsePreset.value,
        maxChecks: 1,
        completionPhrases: completionPhrasePreset.value,
        phases: [{ id: 'descent', category: 'normal', titles: ['descent'] }],
      }).map(({ code }) => code),
    ).toEqual([
      'missingPhase',
      'challengeSpelledDifferently',
      'longChecklist',
      'statuslessResponse',
      'noCompletionLine',
      'noCompletionLine',
    ]);
  });
});

describe('guidanceSettingsSchema', () => {
  it('accepts every preset', () => {
    const settings = {
      statuslessResponses: statuslessResponsePreset.value,
      completionPhrases: completionPhrasePreset.value,
      maxMemoryItems: memoryItemPresets.cap676MultiCrew.value,
      maxChecks: 20,
    };
    for (const { value } of Object.values(phasePresets)) {
      expect(
        guidanceSettingsSchema.parse({ ...settings, phases: value }),
      ).toEqual({ ...settings, phases: value });
    }
  });

  it('rejects a misspelled key, a title with no letter or digit, and a count under 1', () => {
    expect(guidanceSettingsSchema.safeParse({ maxCheck: 3 }).success).toBe(
      false,
    );
    expect(guidanceSettingsSchema.safeParse({ maxChecks: 0 }).success).toBe(
      false,
    );
    expect(
      guidanceSettingsSchema.safeParse({
        phases: [{ id: 'taxi', category: 'normal', titles: ['--'] }],
      }).success,
    ).toBe(false);
  });
});

describe('presets', () => {
  it('cite a source for every preset and every caution', () => {
    const presets = [
      statuslessResponsePreset,
      completionPhrasePreset,
      ...Object.values(memoryItemPresets),
      ...Object.values(phasePresets),
    ];
    for (const { sources } of [
      ...presets,
      ...Object.values(guidanceCautionSources).map((sources) => ({ sources })),
    ]) {
      expect(sources.length).toBeGreaterThan(0);
    }
  });

  it('hold the limits of the sources', () => {
    expect(memoryItemPresets.ac120_71b.value).toBe(2);
    expect(memoryItemPresets.cap676.value).toBe(3);
    expect(memoryItemPresets.cap676MultiCrew.value).toBe(6);
    expect(phasePresets.airplaneFlyingHandbook.value).toHaveLength(11);
    expect(phasePresets.cfr91_503.value.map(({ id }) => id)).toEqual([
      'beforeStartingEngines',
      'beforeTakeoff',
      'cruise',
      'beforeLanding',
      'afterLanding',
      'stoppingEngines',
      'emergencies',
    ]);
  });
});
