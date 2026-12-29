import { CautionCode } from '@/guidance-cautions.js';
import { Category } from '@/schemas/checklist-group.js';
import type { GuidancePhase } from '@/schemas/guidance-settings.js';

/** The guidance a check comes from. */
export enum Guidance {
  /** FAA, Human Performance Considerations in the Use and Design of Aircraft Checklists, January 1995. */
  Faa1995 = 'faa1995',
  /** FAA Advisory Circular 120-71B, Standard Operating Procedures and Pilot Monitoring Duties for Flight Deck Crewmembers, 10 January 2017. */
  Ac120_71b = 'ac120_71b',
  /** Degani and Wiener, Human Factors of Flight-Deck Checklists: The Normal Checklist, NASA CR-177549, May 1990. */
  DeganiWiener1990 = 'deganiWiener1990',
  /** UK CAA CAP 676, Guidance on the Design, Presentation and Use of Emergency and Abnormal Checklists, Issue 3, 30 August 2006. */
  Cap676 = 'cap676',
  /** FAA Airplane Flying Handbook, FAA-H-8083-3C. */
  AirplaneFlyingHandbook = 'airplaneFlyingHandbook',
  /** 14 CFR 91.503. */
  Cfr91_503 = 'cfr91_503',
  /** GAMA Specification No. 1, Specification for Pilot's Operating Handbook, Revision 2, 18 October 1996. */
  Gama1 = 'gama1',
}

/** Where in a document a check comes from, as the document numbers its chapters, paragraphs and pages. */
export interface GuidanceCitation {
  document: Guidance;
  chapter?: string;
  paragraph?: string;
  page?: string;
}

/** A setting for `findGuidanceCautions`, with where it comes from. */
export interface GuidancePreset<Value> {
  value: Value;
  sources: readonly GuidanceCitation[];
}

/** Responses the guidance names as stating no status. The Arabic is ours. */
export const statuslessResponsePreset: GuidancePreset<string[]> = {
  value: [
    'Checked',
    'Check',
    'Set',
    'Tested',
    'Completed',
    'تم الفحص',
    'مفحوص',
    'مفحوصة',
    'مضبوط',
    'مضبوطة',
    'تم الاختبار',
    'مكتمل',
  ],
  sources: [
    { document: Guidance.Faa1995, page: '42' },
    { document: Guidance.Ac120_71b, paragraph: '5.4' },
    { document: Guidance.DeganiWiener1990, paragraph: '6.2.3', page: '41' },
  ],
};

/** Challenges the guidance asks a value of by name: fuel quantity, altimeters and V speeds. "Fuel qty" and "Vspeed" are ours, and so is the Arabic. */
export const valueChallengePreset: GuidancePreset<string[]> = {
  value: [
    'Fuel quantity',
    'Fuel quantities',
    'Fuel qty',
    'Altimeter',
    'V speed',
    'Vspeed',
    'كمية الوقود',
    'كميات الوقود',
    'مقياس الارتفاع',
    'مقياسا الارتفاع',
    'مقاييس الارتفاع',
    'سرعة V',
    'سرعات V',
  ],
  sources: [
    { document: Guidance.Faa1995, page: '44' },
    { document: Guidance.DeganiWiener1990, paragraph: '6.2.3', page: '41–42' },
  ],
};

/** Words that mark a checklist's end. "completed" is ours, for "Checklist completed", and so is the Arabic. */
export const completionPhrasePreset: GuidancePreset<string[]> = {
  value: [
    'complete',
    'completed',
    'end of drill',
    'اكتملت',
    'مكتملة',
    'انتهت القائمة',
    'نهاية الإجراء',
  ],
  sources: [
    { document: Guidance.Ac120_71b, paragraph: '4.6.5' },
    { document: Guidance.Ac120_71b, paragraph: '5.1.6' },
    { document: Guidance.Cap676, chapter: '7', paragraph: '3.2', page: '7-9' },
  ],
};

/** The most memory items each source allows in a checklist. */
export const memoryItemPresets: Record<
  'ac120_71b' | 'cap676' | 'cap676MultiCrew',
  GuidancePreset<number>
> = {
  /** "less than three items". */
  ac120_71b: {
    value: 2,
    sources: [{ document: Guidance.Ac120_71b, paragraph: '4.2.5' }],
  },
  /** "preferably fewer than four". */
  cap676: {
    value: 3,
    sources: [
      {
        document: Guidance.Cap676,
        chapter: '7',
        paragraph: '2.6',
        page: '7-7',
      },
    ],
  },
  /** "certainly no more than six for multi-crew operations". */
  cap676MultiCrew: {
    value: 6,
    sources: [
      {
        document: Guidance.Cap676,
        chapter: '7',
        paragraph: '2.6',
        page: '7-7',
      },
    ],
  },
};

const beforeEngineStartTitles = [
  'before engine start',
  'before starting engine',
  'before start',
  'قبل تشغيل المحرك',
  'قبل بدء تشغيل المحرك',
];
const beforeTakeoffTitles = [
  'before takeoff',
  'pre takeoff',
  'run up',
  'ground check',
  'before departure',
  'line up',
  'قبل الإقلاع',
  'اختبار المحرك',
];
const cruiseTitles = [
  'cruise',
  'cruising',
  'الطيران المستوي',
  'الطيران المستقيم',
];
const beforeLandingTitles = [
  'before landing',
  'landing',
  'قبل الهبوط',
  'الهبوط',
];
const afterLandingTitles = ['after landing', 'post landing', 'بعد الهبوط'];
const shutdownTitles = [
  'shutdown',
  'securing',
  'stopping engine',
  'إيقاف المحرك',
  'إيقاف تشغيل المحرك',
  'تأمين الطائرة',
];

/** The phases each source lists a checklist for. The ids follow the source's words; the titles that match them, in English and in Arabic, are ours. */
export const phasePresets: Record<
  'airplaneFlyingHandbook' | 'cfr91_503',
  GuidancePreset<GuidancePhase[]>
> = {
  /** The phases of flight a checklist covers, from the preflight inspection to engine shutdown and securing. */
  airplaneFlyingHandbook: {
    value: [
      {
        id: 'preflightInspection',
        category: Category.Normal,
        titles: ['preflight', 'walkaround', 'قبل الطيران', 'الفحص الخارجي'],
      },
      {
        id: 'beforeEngineStart',
        category: Category.Normal,
        titles: beforeEngineStartTitles,
      },
      {
        id: 'engineStarting',
        category: Category.Normal,
        titles: [
          'engine start',
          'starting engine',
          'start engine',
          'starting',
          'normal start',
          'تشغيل المحرك',
        ],
      },
      {
        id: 'beforeTaxiing',
        category: Category.Normal,
        titles: [
          'before taxi',
          'taxi',
          'after start',
          'قبل سير الطائرة على الممرات',
          'سير الطائرة على الممرات',
          'قبل سير الطائرة على الممر',
          'سير الطائرة على الممر',
          'قبل السير على الممر',
          'السير على الممر',
        ],
      },
      {
        id: 'beforeTakeoff',
        category: Category.Normal,
        titles: beforeTakeoffTitles,
      },
      {
        id: 'afterTakeoff',
        category: Category.Normal,
        titles: [
          'after takeoff',
          'climb',
          'cruise climb',
          'بعد الإقلاع',
          'الصعود',
        ],
      },
      { id: 'cruise', category: Category.Normal, titles: cruiseTitles },
      {
        id: 'descent',
        category: Category.Normal,
        titles: ['descent', 'النزول'],
      },
      {
        id: 'beforeLanding',
        category: Category.Normal,
        titles: beforeLandingTitles,
      },
      {
        id: 'afterLanding',
        category: Category.Normal,
        titles: afterLandingTitles,
      },
      {
        id: 'engineShutdownAndSecuring',
        category: Category.Normal,
        titles: shutdownTitles,
      },
    ],
    sources: [{ document: Guidance.AirplaneFlyingHandbook, page: '1-15' }],
  },
  /** The procedures a cockpit checklist must contain under 14 CFR 91.503(b). */
  cfr91_503: {
    value: [
      {
        id: 'beforeStartingEngines',
        category: Category.Normal,
        titles: beforeEngineStartTitles,
      },
      {
        id: 'beforeTakeoff',
        category: Category.Normal,
        titles: beforeTakeoffTitles,
      },
      { id: 'cruise', category: Category.Normal, titles: cruiseTitles },
      {
        id: 'beforeLanding',
        category: Category.Normal,
        titles: beforeLandingTitles,
      },
      {
        id: 'afterLanding',
        category: Category.Normal,
        titles: afterLandingTitles,
      },
      {
        id: 'stoppingEngines',
        category: Category.Normal,
        titles: shutdownTitles,
      },
      { id: 'emergencies', category: Category.Emergency, titles: [] },
    ],
    sources: [{ document: Guidance.Cfr91_503, paragraph: '(b)' }],
  },
};

/** The guidance behind each caution `findGuidanceCautions` returns. */
export const guidanceCautionSources: Record<
  CautionCode,
  readonly GuidanceCitation[]
> = {
  [CautionCode.MissingPhase]: [
    { document: Guidance.AirplaneFlyingHandbook, page: '1-15' },
    { document: Guidance.Cfr91_503, paragraph: '(b)' },
  ],
  [CautionCode.ChallengeSpelledDifferently]: [
    { document: Guidance.Ac120_71b, paragraph: '4.3.1' },
  ],
  [CautionCode.ResponseSpelledDifferently]: [
    { document: Guidance.Ac120_71b, paragraph: '4.3.1' },
  ],
  [CautionCode.LongChecklist]: [
    { document: Guidance.Faa1995, page: '41' },
    { document: Guidance.DeganiWiener1990, paragraph: '7.1.1', page: '48' },
  ],
  [CautionCode.TooManyMemoryItems]: [
    { document: Guidance.Ac120_71b, paragraph: '4.2.5' },
    { document: Guidance.Cap676, chapter: '7', paragraph: '2.6', page: '7-7' },
  ],
  [CautionCode.MemoryItemsNotFirst]: [
    { document: Guidance.Faa1995, page: '42' },
    { document: Guidance.Cap676, chapter: '7', paragraph: '2.6', page: '7-7' },
  ],
  [CautionCode.StatuslessResponse]: [
    { document: Guidance.Faa1995, page: '42' },
    { document: Guidance.Faa1995, page: '44' },
    { document: Guidance.Ac120_71b, paragraph: '5.4' },
    { document: Guidance.DeganiWiener1990, paragraph: '6.2.3', page: '41–42' },
  ],
  [CautionCode.MissingResponse]: [
    { document: Guidance.Gama1, paragraph: '4.5', page: '4-1' },
    ...valueChallengePreset.sources,
  ],
  [CautionCode.CautionAfterAction]: [
    { document: Guidance.Cap676, chapter: '7', paragraph: '2.7', page: '7-7' },
    { document: Guidance.Ac120_71b, paragraph: '4.7' },
  ],
  [CautionCode.NoCompletionLine]: [
    ...completionPhrasePreset.sources,
    { document: Guidance.DeganiWiener1990, paragraph: '5.3', page: '31' },
  ],
};
