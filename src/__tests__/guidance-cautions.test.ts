import { describe, expect, it } from 'vitest';

import {
  Category,
  CautionCode,
  type ChecklistFile,
  type ChecklistGroup,
  type ChecklistItem,
  ItemType,
  completionPhrasePreset,
  findGuidanceCautions,
  guidanceCautionSources,
  guidanceSettingsSchema,
  memoryItemPresets,
  phasePresets,
  statuslessResponsePreset,
  valueChallengePreset,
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
  type: ItemType.Challenge,
  challenge: 'Mixture',
  response: 'RICH',
};

function buildFile(...groups: ChecklistGroup[]): ChecklistFile {
  return { formatVersion: 1, metadata: {}, groups };
}

function buildGroup(
  titles: string[],
  category: ChecklistGroup['category'] = Category.Normal,
): ChecklistGroup {
  return {
    title: category === Category.Normal ? 'Normal' : 'Emergency',
    category,
    checklists: titles.map((title) => ({ title, items: [mixture] })),
  };
}

/** A file with one normal checklist. */
function buildList(items: ChecklistItem[]): ChecklistFile {
  return buildFile({
    title: 'Normal',
    category: Category.Normal,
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
        buildList([mixture, { type: ItemType.Challenge, challenge: 'Flaps' }]),
      ),
    ).toEqual([]);
  });

  describe('statuslessResponse', () => {
    const settings = { statuslessResponses: statuslessResponsePreset.value };

    it('finds a response that is only statusless words, in any case', () => {
      const responses = [
        'TESTED',
        'Checked.',
        'CHECKED & SET',
        'checked and set',
        'Set / Tested',
      ];
      const file = buildList(
        responses.map((response) => ({
          type: ItemType.Challenge,
          challenge: 'Altimeter',
          response,
        })),
      );
      expect(findGuidanceCautions(file, settings)).toEqual(
        responses.map((_, index) => ({
          code: CautionCode.StatuslessResponse,
          ...at(index),
        })),
      );
    });

    it('finds the words whatever their marks, hamzas and tatweel', () => {
      const file = buildList([
        { type: ItemType.Challenge, challenge: 'الوقود', response: 'تمّ الفحص' },
        {
          type: ItemType.Challenge,
          challenge: 'الزيت',
          response: 'تم الفحـص.',
        },
        {
          type: ItemType.Challenge,
          challenge: 'البطارية',
          response: 'ﺗﻢ ﺍﻟﻔﺤﺺ',
        },
        {
          type: ItemType.Challenge,
          challenge: 'القلابات',
          response: 'تم الفحص ٣٠',
        },
      ]);
      expect(
        findGuidanceCautions(file, {
          statuslessResponses: ['تم الفحص'],
        }).filter(({ code }) => code === CautionCode.StatuslessResponse),
      ).toEqual(
        [0, 1, 2].map((index) => ({
          code: CautionCode.StatuslessResponse,
          ...at(index),
        })),
      );
    });

    const isStatusless = (response: string, words = settings) =>
      findGuidanceCautions(
        buildList([
          { type: ItemType.Challenge, challenge: 'المفتاح', response },
        ]),
        words,
      ).some(({ code }) => code === CautionCode.StatuslessResponse);

    it.each([
      'تم الفحص',
      'مفحوص',
      'مفحوصة',
      'مضبوط',
      'مضبوطة',
      'تم الاختبار',
      'مكتمل',
    ])('finds "%s" with the preset', (response) => {
      expect(isStatusless(response)).toBe(true);
    });

    it.each([
      'مفحوص ومضبوط',
      'مفحوص و مضبوط',
      'مفحوص وَمضبوط',
      'مفحوص، مضبوط',
      'مفحوص، ومضبوط',
      'تم الفحص وتم الاختبار ومضبوط.',
      'CHECKED ومضبوط',
      'مفحوص and SET',
    ])('finds statusless words joined in "%s"', (response) => {
      expect(isStatusless(response)).toBe(true);
    });

    it.each([
      'وقود',
      'مفحوص ووقود',
      'وقود ومفحوص',
      'مفحوص مضبوط',
      'مضبوط ٣٠',
      'مفحوص وممتلئ',
      'و',
      'مكتملة',
      'AS REQUIRED',
      'حسب الحاجة',
    ])('passes "%s"', (response) => {
      expect(isStatusless(response)).toBe(false);
    });

    it('finds a word of the caller that starts with a waw', () => {
      const words = { statuslessResponses: ['تم وضعه', 'واضح', 'مفحوص'] };
      expect(isStatusless('تم وضعه', words)).toBe(true);
      expect(isStatusless('مفحوص وتم وضعه وواضح', words)).toBe(true);
      expect(isStatusless('مفحوص واضح', words)).toBe(false);
      expect(isStatusless('تم', words)).toBe(false);
      expect(isStatusless('ضعه', words)).toBe(false);
    });

    it('reads a response of any length', () => {
      expect(isStatusless('و'.repeat(100_000))).toBe(false);
      const long = 'مفحوص و'.repeat(10_000);
      expect(isStatusless(`${long}مضبوط`)).toBe(true);
      expect(isStatusless(`${long}ممتلئ`)).toBe(false);
    });

    it('passes a response that states a value, and a challenge with none', () => {
      const file = buildList([
        {
          type: ItemType.Challenge,
          challenge: 'Altimeter',
          response: 'SET 29.92',
        },
        { type: ItemType.Challenge, challenge: 'Flaps', response: 'UP' },
        { type: ItemType.Challenge, challenge: 'Takeoff briefing' },
      ]);
      expect(findGuidanceCautions(file, settings)).toEqual([]);
    });

    it('runs only when the words are given', () => {
      const file = buildList([
        { type: ItemType.Challenge, challenge: 'Altimeter', response: 'SET' },
      ]);
      expect(findGuidanceCautions(file)).toEqual([]);
    });
  });

  describe('with valueChallenges', () => {
    const settings = {
      statuslessResponses: statuslessResponsePreset.value,
      valueChallenges: valueChallengePreset.value,
    };
    const check = (challenge: string, response?: string): ChecklistItem => ({
      type: ItemType.Challenge,
      challenge,
      ...(response !== undefined && { response }),
    });
    const under: ChecklistItem = {
      type: ItemType.Challenge,
      challenge: 'Left',
      response: '19 GAL',
      indent: 1,
    };
    const find = (items: ChecklistItem[], given = settings) =>
      findGuidanceCautions(buildList(items), given);

    it.each([
      'Fuel quantity',
      'FUEL QTY indications',
      'Fuel Quantity Gauges',
      'Totalized fuel quantity',
      'Fuel quantities',
      'Altimeter(s)',
      'ALTIMETERS (PFD & Standby)',
      'Altimeter/DG',
      'V speeds',
      'Takeoff V-speeds',
      'V speeds (V1, VR, V2)',
      'V-speed bugs',
      'VSPEEDS',
      'كمّية الوقود',
      'ضبط مقياس الارتفاع',
      'سرعات V',
      'كميات الوقود',
      'مقياسا الارتفاع',
      'مقاييس الارتفاع',
      'مقياس الاتجاه ومقياس الارتفاع',
    ])('finds "%s" with a statusless response', (challenge) => {
      expect(find([check(challenge, 'CHECK')])).toEqual([
        { code: CautionCode.StatuslessResponse, ...at(0) },
      ]);
    });

    it.each([
      'Fuel selector',
      'Fuel pressure',
      'Parking brake',
      'Flight instruments',
      'Rev speeds',
      'مضخة الوقود',
    ])('passes "%s" with a statusless response', (challenge) => {
      expect(find([check(challenge, 'SET')])).toEqual([]);
    });

    it('passes one with its value, or that says how it is checked', () => {
      expect(
        find([
          check('Fuel quantity', '38 GAL'),
          check('Fuel quantity', 'CHECK VISUALLY'),
          check('Altimeter', 'SET 29.92'),
        ]),
      ).toEqual([]);
    });

    it('finds one with no response where another challenge has one', () => {
      expect(
        find([mixture, check('Altimeter'), check('Takeoff briefing')]),
      ).toEqual([{ code: CautionCode.MissingResponse, ...at(1) }]);
    });

    it('passes one with no response in a list of things to do', () => {
      expect(
        find([
          check('Fuel quantity'),
          check('Altimeter'),
          { type: ItemType.Note, text: 'Set 29.92 above 18,000 feet.' },
        ]),
      ).toEqual([]);
    });

    it('passes one with its value in its words or under it, and a heading', () => {
      expect(
        find([
          check('Altimeter 29.92'),
          check('مقياس الارتفاع ٢٩٫٩٢'),
          check('Fuel quantity'),
          under,
          { type: ItemType.Challenge, challenge: 'V speeds', centered: true },
        ]),
      ).toEqual([]);
    });

    it('passes one with its value elsewhere, whatever the response', () => {
      expect(
        find([
          check('Altimeter 29.92', 'SET'),
          check('Fuel quantity', 'CHECK'),
          under,
        ]),
      ).toEqual([]);
    });

    it.each<ChecklistItem>([
      { type: ItemType.Blank },
      { type: ItemType.Note, text: 'Read both gauges.', indent: 1 },
      { type: ItemType.Caution, text: 'Gauges can be wrong.', indent: 1 },
    ])('looks past a $type for the value under it', (between) => {
      expect(
        find([mixture, check('Fuel quantity'), between, under]).filter(
          ({ code }) => code === CautionCode.MissingResponse,
        ),
      ).toEqual([]);
    });

    it('takes no challenge for a name with no letter left', () => {
      expect(find([mixture], { ...settings, valueChallenges: ['ـ'] })).toEqual(
        [],
      );
      expect(
        find([check('Mixture', 'SET')], {
          ...settings,
          valueChallenges: ['ـ'],
        }),
      ).toEqual([]);
    });

    it('finds one whose only lines under it are a caution', () => {
      const caution: ChecklistItem = {
        type: ItemType.Caution,
        text: 'Gauges can be wrong.',
        indent: 1,
      };
      expect(
        find([mixture, check('Fuel quantity'), caution, mixture]).map(
          ({ code }) => code,
        ),
      ).toEqual([CautionCode.MissingResponse, CautionCode.CautionAfterAction]);
    });

    it('finds only a missing response when no words are given', () => {
      const { valueChallenges } = settings;
      const items = [check('Altimeter', 'SET'), check('Fuel quantity')];
      expect(
        findGuidanceCautions(buildList(items), { valueChallenges }),
      ).toEqual([{ code: CautionCode.MissingResponse, ...at(1) }]);
    });

    it.each([Category.Abnormal, Category.Emergency])(
      'asks for no value in a checklist of the %s category',
      (category) => {
        const items = [
          check('Fuel quantity', 'CHECK'),
          check('Altimeter'),
          mixture,
        ];
        const file = buildFile({
          title: 'Group',
          category,
          checklists: [{ title: 'Engine failure', items }],
        });
        expect(findGuidanceCautions(file, settings)).toEqual([]);
      },
    );

    it('finds nothing with no challenges named', () => {
      const items = [check('Altimeter', 'SET'), check('Fuel quantity')];
      expect(find(items, { ...settings, valueChallenges: [] })).toEqual([]);
    });
  });

  describe('longChecklist', () => {
    it('finds a checklist with more challenges than the most, counting challenges only', () => {
      const items: ChecklistItem[] = [
        mixture,
        { type: ItemType.Note, text: 'Check the placard.' },
        { type: ItemType.Blank },
        mixture,
        mixture,
      ];
      expect(findGuidanceCautions(buildList(items), { maxChecks: 2 })).toEqual([
        {
          code: CautionCode.LongChecklist,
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
          type: ItemType.Challenge,
          challenge: 'Before takeoff checklist',
          response: 'COMPLETE',
        },
        { type: ItemType.Text, text: 'Checklist completed' },
        { type: ItemType.Title, text: 'End of drill' },
      ];
      for (const last of lasts) {
        expect(
          findGuidanceCautions(
            buildList([mixture, last, { type: ItemType.Blank }]),
            settings,
          ),
        ).toEqual([]);
      }
    });

    it.each([
      ['قائمة ما قبل الإقلاع', 'مكتملة'],
      ['قائمة ما قبل الإقلاع', 'اكتملت'],
      ['انتهت القائمة', undefined],
      ['نهاية الإجراء', undefined],
    ])(
      'passes "%s" with response "%s" as the last line',
      (challenge, response) => {
        const last: ChecklistItem = {
          type: ItemType.Challenge,
          challenge,
          ...(response !== undefined && { response }),
        };
        expect(
          findGuidanceCautions(buildList([mixture, last]), {
            ...settings,
            statuslessResponses: statuslessResponsePreset.value,
          }),
        ).toEqual([]);
      },
    );

    it('passes a phrase whatever its marks, and finds it only as whole words', () => {
      const arabic = { completionPhrases: ['اكتملت'] };
      const build = (text: string) =>
        buildList([mixture, { type: ItemType.Text, text }]);
      expect(findGuidanceCautions(build('اكتملتْ القائمة'), arabic)).toEqual([]);
      expect(findGuidanceCautions(build('القائمة: اكتمـلت'), arabic)).toEqual(
        [],
      );
      expect(findGuidanceCautions(build('مااكتملت'), arabic)).toEqual([
        {
          code: CautionCode.NoCompletionLine,
          groupIndex: 0,
          checklistIndex: 0,
        },
      ]);
    });

    it('finds a last line without one, matching whole words only', () => {
      for (const last of [
        mixture,
        { type: ItemType.Text, text: 'Incomplete' } as const,
        { type: ItemType.Text, text: 'End of the drill' } as const,
      ]) {
        expect(findGuidanceCautions(buildList([last]), settings)).toEqual([
          {
            code: CautionCode.NoCompletionLine,
            groupIndex: 0,
            checklistIndex: 0,
          },
        ]);
      }
    });

    it('leaves an empty checklist to findChecklistProblems', () => {
      expect(findGuidanceCautions(buildList([]), settings)).toEqual([]);
      expect(
        findGuidanceCautions(buildList([{ type: ItemType.Blank }]), settings),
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
        ).map(
          (caution) =>
            caution.code === CautionCode.MissingPhase && caution.phaseId,
        ),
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
          category: Category.Normal,
          titles: ['قبل الإقلاع'],
        },
        {
          id: 'cruise',
          category: Category.Normal,
          titles: ['الطيران المستوي'],
        },
      ];
      expect(
        findGuidanceCautions(buildFile(buildGroup(['قبلَ الاقلاع'])), {
          phases,
        }),
      ).toEqual([{ code: CautionCode.MissingPhase, phaseId: 'cruise' }]);
    });

    /** The phases of a preset that one normal checklist with a title is for. */
    const findCovered = (title: string, { phases }: typeof handbook) => {
      const missing = findGuidanceCautions(buildFile(buildGroup([title])), {
        phases,
      }).map(
        (caution) =>
          caution.code === CautionCode.MissingPhase && caution.phaseId,
      );
      return phases.map(({ id }) => id).filter((id) => !missing.includes(id));
    };

    it.each([
      ['ما قبل الطيران', 'preflightInspection', undefined],
      ['الفحص الخارجي', 'preflightInspection', undefined],
      ['قبل تشغيل المحرك', 'beforeEngineStart', 'beforeStartingEngines'],
      ['قبل بدء تشغيل المحرك', 'beforeEngineStart', 'beforeStartingEngines'],
      ['بدء تشغيل المحرك', 'engineStarting', undefined],
      ['سير الطائرة على الممرات', 'beforeTaxiing', undefined],
      ['سير الطائرة على الممر', 'beforeTaxiing', undefined],
      ['قبل السير على الممر', 'beforeTaxiing', undefined],
      ['قبل الاقلاع', 'beforeTakeoff', 'beforeTakeoff'],
      ['اختبار المحرك', 'beforeTakeoff', 'beforeTakeoff'],
      ['بعد الإقلاع', 'afterTakeoff', undefined],
      ['الصعود', 'afterTakeoff', undefined],
      ['الطيران المستوي', 'cruise', 'cruise'],
      ['الطيران المستقيم', 'cruise', 'cruise'],
      ['النزول', 'descent', undefined],
      ['قبل الهبوط', 'beforeLanding', 'beforeLanding'],
      ['الهبوط', 'beforeLanding', 'beforeLanding'],
      ['بعد الهبوط', 'afterLanding', 'afterLanding'],
      ['إيقاف المحرك', 'engineShutdownAndSecuring', 'stoppingEngines'],
      ['إيقاف تشغيل المحرك', 'engineShutdownAndSecuring', 'stoppingEngines'],
      ['تأمين الطائرة', 'engineShutdownAndSecuring', 'stoppingEngines'],
    ])('counts "%s" for its phase alone', (title, phase, procedure) => {
      expect(findCovered(title, handbook)).toEqual([phase]);
      expect(findCovered(title, regulation)).toEqual(
        procedure === undefined ? [] : [procedure],
      );
    });

    it('counts a checklist for the phase whose title it holds at most length', () => {
      const phases = findGuidanceCautions(
        buildFile(buildGroup(['Before engine start', 'After landing'])),
        handbook,
      ).map(
        (caution) =>
          caution.code === CautionCode.MissingPhase && caution.phaseId,
      );
      expect(phases).toContain('engineStarting');
      expect(phases).toContain('beforeLanding');
      expect(phases).not.toContain('beforeEngineStart');
      expect(phases).not.toContain('afterLanding');
    });

    it.each([
      ['beforeTaxiing', 'After Starting and Taxi'],
      ['engineStarting', 'Starting'],
      ['engineStarting', 'Normal Start - Cold Engine'],
      ['beforeTakeoff', 'Pre-Takeoff'],
      ['beforeTakeoff', 'Taxiing and Pre-Takeoff'],
      ['beforeTakeoff', 'Ground Check'],
      ['beforeTakeoff', 'Before Departure'],
      ['beforeTakeoff', 'Line Up'],
      ['afterTakeoff', 'Cruise Climb'],
      ['cruise', 'Cruising'],
      ['afterLanding', 'Post Landing'],
    ])('counts for %s a checklist named "%s"', (phaseId, title) => {
      const missing = findGuidanceCautions(
        buildFile(buildGroup([title])),
        handbook,
      ).flatMap((caution) =>
        caution.code === CautionCode.MissingPhase ? [caution.phaseId] : [],
      );
      expect(missing).toHaveLength(handbookPhases.length - 1);
      expect(missing).not.toContain(phaseId);
    });

    it('still counts "Before Starting" for the phase before the start', () => {
      expect(
        findGuidanceCautions(buildFile(buildGroup(['Before Starting'])), {
          phases: handbook.phases,
        }),
      ).not.toContainEqual({
        code: CautionCode.MissingPhase,
        phaseId: 'beforeEngineStart',
      });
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
          buildFile(normal, buildGroup(['Engine fire'], Category.Emergency)),
          regulation,
        ),
      ).toEqual([]);
      expect(findGuidanceCautions(buildFile(normal), regulation)).toEqual([
        { code: CautionCode.MissingPhase, phaseId: 'emergencies' },
      ]);
      expect(
        findGuidanceCautions(
          buildFile(buildGroup(['Cruise'], Category.Emergency)),
          {
            phases: [
              { id: 'cruise', category: Category.Normal, titles: ['cruise'] },
            ],
          },
        ),
      ).toEqual([{ code: CautionCode.MissingPhase, phaseId: 'cruise' }]);
    });
  });

  describe('memory items', () => {
    const memory = (challenge: string): ChecklistItem => ({
      type: ItemType.Challenge,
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
          code: CautionCode.TooManyMemoryItems,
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
            { type: ItemType.Warning, text: 'Land as soon as possible.' },
            memory('Mixture'),
            mixture,
            memory('Fuel'),
            memory('Master'),
          ]),
        ),
      ).toEqual([{ code: CautionCode.MemoryItemsNotFirst, ...at(3) }]);
    });
  });

  describe('spelled differently', () => {
    it('finds a challenge and a response written two ways across checklists', () => {
      const file = buildFile({
        title: 'Normal',
        category: Category.Normal,
        checklists: [
          {
            title: 'Before takeoff',
            items: [
              {
                type: ItemType.Challenge,
                challenge: 'Fuel pump',
                response: 'ON',
              },
              {
                type: ItemType.Challenge,
                challenge: 'Carb heat',
                response: 'COLD',
              },
            ],
          },
          {
            title: 'Before landing',
            items: [
              {
                type: ItemType.Challenge,
                challenge: 'FUEL PUMP',
                response: 'On',
              },
              {
                type: ItemType.Challenge,
                challenge: 'Fuel-pump',
                response: 'ON',
              },
              {
                type: ItemType.Challenge,
                challenge: 'Carb heat',
                response: 'HOT',
              },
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
          code: CautionCode.ChallengeSpelledDifferently,
          spellings: [
            { text: 'Fuel pump', items: [location(0, 0)] },
            { text: 'FUEL PUMP', items: [location(1, 0)] },
            { text: 'Fuel-pump', items: [location(1, 1)] },
          ],
        },
        {
          code: CautionCode.ResponseSpelledDifferently,
          spellings: [
            { text: 'ON', items: [location(0, 0), location(1, 1)] },
            { text: 'On', items: [location(1, 0)] },
          ],
        },
      ]);
    });
  });

  it.each([
    ['85 KIAS', '> 85 KIAS'],
    ['IAS = 85 KIAS', 'IAS ≥ 85 KIAS'],
    ['< 1 HR', '> 1 HR'],
    ['2500 RPM', '±2500 RPM'],
    ['2500 RPM', '+/- 2500 RPM'],
  ])('takes "%s" and "%s" for two values', (one, other) => {
    const respond = (response: string): ChecklistItem => ({
      type: ItemType.Challenge,
      challenge: 'Airspeed',
      response,
    });
    expect(
      findGuidanceCautions(buildList([respond(one), respond(other)])),
    ).toEqual([]);
  });

  it('keeps an asterisk, which marks a step and is no part of its spelling', () => {
    const find = (...challenges: string[]) =>
      findGuidanceCautions(
        buildList(
          challenges.map((challenge) => ({
            type: ItemType.Challenge,
            challenge,
            response: 'ON',
          })),
        ),
      );
    expect(find('*FUEL PUMP', 'FUEL PUMP')).toEqual([]);
    expect(find('*FUEL PUMP', '* Fuel Pump')[0]?.code).toBe(
      CautionCode.ChallengeSpelledDifferently,
    );
  });

  it.each([
    ['≥ 85 KIAS', '>= 85 KIAS'],
    ['± 5°', '+/-5°'],
    ['> 85 KIAS', '>85 KIAS'],
  ])('takes "%s" and "%s" for one value written two ways', (one, other) => {
    const [caution] = findGuidanceCautions(
      buildList(
        [one, other].map((response) => ({
          type: ItemType.Challenge,
          challenge: 'Airspeed',
          response,
        })),
      ),
    );
    expect(caution?.code).toBe(CautionCode.ResponseSpelledDifferently);
  });

  it('finds one word written with and without its marks, and one number in two kinds of digits', () => {
    const file = buildList([
      { type: ItemType.Challenge, challenge: 'المولد', response: 'مغلق' },
      { type: ItemType.Challenge, challenge: 'المولِّد', response: 'مُغلق' },
      { type: ItemType.Challenge, challenge: 'القلابات', response: '٣٠' },
      { type: ItemType.Challenge, challenge: 'القلابات', response: '30' },
    ]);
    expect(findGuidanceCautions(file)).toEqual([
      {
        code: CautionCode.ChallengeSpelledDifferently,
        spellings: [
          { text: 'المولد', items: [at(0)] },
          { text: 'المولِّد', items: [at(1)] },
        ],
      },
      {
        code: CautionCode.ResponseSpelledDifferently,
        spellings: [
          { text: 'مغلق', items: [at(0)] },
          { text: 'مُغلق', items: [at(1)] },
        ],
      },
      {
        code: CautionCode.ResponseSpelledDifferently,
        spellings: [
          { text: '٣٠', items: [at(2)] },
          { text: '30', items: [at(3)] },
        ],
      },
    ]);
  });

  describe('cautionAfterAction', () => {
    const caution: ChecklistItem = {
      type: ItemType.Caution,
      text: 'Hot surface.',
    };
    const warning: ChecklistItem = {
      type: ItemType.Warning,
      text: 'Land now.',
    };

    it('finds a caution indented under the challenge before it', () => {
      expect(
        findGuidanceCautions(
          buildList([
            mixture,
            { ...caution, indent: 1 },
            mixture,
            { type: ItemType.Challenge, challenge: 'Flaps', indent: 1 },
            { ...warning, indent: 1 },
            mixture,
          ]),
        ),
      ).toEqual([
        { code: CautionCode.CautionAfterAction, ...at(1), actionIndex: 0 },
      ]);
    });

    it('finds cautions and warnings after the last challenge', () => {
      expect(
        findGuidanceCautions(
          buildList([
            caution,
            mixture,
            { type: ItemType.Blank },
            warning,
            caution,
          ]),
        ),
      ).toEqual([
        { code: CautionCode.CautionAfterAction, ...at(3), actionIndex: 1 },
        { code: CautionCode.CautionAfterAction, ...at(4), actionIndex: 1 },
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
            { type: ItemType.Note, text: 'Then land.' },
          ]),
        ),
      ).toEqual([]);
    });
  });

  it('gives file-wide cautions first, then each checklist in order', () => {
    const file = buildFile(
      {
        title: 'Normal',
        category: Category.Normal,
        checklists: [
          {
            title: 'Cruise',
            items: [
              {
                type: ItemType.Challenge,
                challenge: 'Altimeter',
                response: 'SET',
              },
              mixture,
            ],
          },
        ],
      },
      {
        title: 'Emergency',
        category: Category.Emergency,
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
        phases: [
          { id: 'descent', category: Category.Normal, titles: ['descent'] },
        ],
      }).map(({ code }) => code),
    ).toEqual([
      CautionCode.MissingPhase,
      CautionCode.ChallengeSpelledDifferently,
      CautionCode.LongChecklist,
      CautionCode.StatuslessResponse,
      CautionCode.NoCompletionLine,
      CautionCode.NoCompletionLine,
    ]);
  });
});

describe('guidanceSettingsSchema', () => {
  it('accepts every preset', () => {
    const settings = {
      statuslessResponses: statuslessResponsePreset.value,
      valueChallenges: valueChallengePreset.value,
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
        phases: [{ id: 'taxi', category: Category.Normal, titles: ['--'] }],
      }).success,
    ).toBe(false);
  });
});

describe('presets', () => {
  it('cite a source for every preset and every caution', () => {
    const presets = [
      statuslessResponsePreset,
      valueChallengePreset,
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
