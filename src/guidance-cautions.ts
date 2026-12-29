import { andWords } from '@/checklist-words.js';
import type { ItemLocation } from '@/export-losses.js';
import type { ChecklistFile } from '@/schemas/checklist-file.js';
import { Category } from '@/schemas/checklist-group.js';
import { type ChecklistItem, ItemType } from '@/schemas/checklist-item.js';
import type { Checklist } from '@/schemas/checklist.js';
import type {
  GuidancePhase,
  GuidanceSettings,
} from '@/schemas/guidance-settings.js';
import { foldText } from '@/text-folding.js';

/** What a `GuidanceCaution` reports. */
export enum CautionCode {
  MissingPhase = 'missingPhase',
  ChallengeSpelledDifferently = 'challengeSpelledDifferently',
  ResponseSpelledDifferently = 'responseSpelledDifferently',
  LongChecklist = 'longChecklist',
  TooManyMemoryItems = 'tooManyMemoryItems',
  MemoryItemsNotFirst = 'memoryItemsNotFirst',
  StatuslessResponse = 'statuslessResponse',
  MissingResponse = 'missingResponse',
  CautionAfterAction = 'cautionAfterAction',
  NoCompletionLine = 'noCompletionLine',
}

/** No checklist is for a phase of flight in `phases`. */
export interface MissingPhaseCaution {
  code: CautionCode.MissingPhase;
  phaseId: string;
}

/** One way a text is written, and the items that write it so. */
export interface Spelling {
  text: string;
  items: ItemLocation[];
}

/** One challenge written in more than one way: the same once case, spaces and punctuation are removed. A sign of comparison, `=`, `±` and `*` stay. */
export interface ChallengeSpelledDifferentlyCaution {
  code: CautionCode.ChallengeSpelledDifferently;
  spellings: Spelling[];
}

/** One response written in more than one way: the same once case, spaces and punctuation are removed. A sign of comparison, `=`, `±` and `*` stay. */
export interface ResponseSpelledDifferentlyCaution {
  code: CautionCode.ResponseSpelledDifferently;
  spellings: Spelling[];
}

/** A checklist with more challenges than `maxChecks`. */
export interface LongChecklistCaution {
  code: CautionCode.LongChecklist;
  groupIndex: number;
  checklistIndex: number;
  checkCount: number;
}

/** A checklist with more memory items than `maxMemoryItems`. */
export interface TooManyMemoryItemsCaution {
  code: CautionCode.TooManyMemoryItems;
  groupIndex: number;
  checklistIndex: number;
  memoryItemCount: number;
}

/** The first memory item of a checklist that comes after a challenge that is not one. */
export interface MemoryItemsNotFirstCaution extends ItemLocation {
  code: CautionCode.MemoryItemsNotFirst;
}

/** A challenge whose response is only words in `statuslessResponses`. With `valueChallenges`, one of those in a normal checklist, unless its value is in the challenge or on the lines under it. */
export interface StatuslessResponseCaution extends ItemLocation {
  code: CautionCode.StatuslessResponse;
}

/** A challenge in `valueChallenges` with no response, in a normal checklist where another challenge has one. Not when it is centered, has a number in it, or has another line indented under it. */
export interface MissingResponseCaution extends ItemLocation {
  code: CautionCode.MissingResponse;
}

/** A caution or a warning after the challenge at `actionIndex`, which it is about: indented under it, or after it at the end of the checklist. */
export interface CautionAfterActionCaution extends ItemLocation {
  code: CautionCode.CautionAfterAction;
  actionIndex: number;
}

/** A checklist whose last line has none of `completionPhrases`. */
export interface NoCompletionLineCaution {
  code: CautionCode.NoCompletionLine;
  groupIndex: number;
  checklistIndex: number;
}

/** Something the published guidance on checklist design advises against. */
export type GuidanceCaution =
  | MissingPhaseCaution
  | ChallengeSpelledDifferentlyCaution
  | ResponseSpelledDifferentlyCaution
  | LongChecklistCaution
  | TooManyMemoryItemsCaution
  | MemoryItemsNotFirstCaution
  | StatuslessResponseCaution
  | MissingResponseCaution
  | CautionAfterActionCaution
  | NoCompletionLineCaution;

/** Returns what the guidance on checklist design advises against in a file: phases with no checklist, then challenges and responses spelled more than one way, then for each checklist its length, its memory items, its items in order and its last line. A check that needs a setting runs only when it is given. */
export function findGuidanceCautions(
  file: ChecklistFile,
  settings: GuidanceSettings = {},
): GuidanceCaution[] {
  const cautions: GuidanceCaution[] = findMissingPhases(
    file,
    settings.phases ?? [],
  ).map((phaseId) => ({ code: CautionCode.MissingPhase, phaseId }));

  for (const spellings of findSpellings(file, 'challenge')) {
    cautions.push({ code: CautionCode.ChallengeSpelledDifferently, spellings });
  }
  for (const spellings of findSpellings(file, 'response')) {
    cautions.push({ code: CautionCode.ResponseSpelledDifferently, spellings });
  }

  file.groups.forEach((group, groupIndex) => {
    group.checklists.forEach((checklist, checklistIndex) => {
      cautions.push(
        ...findChecklistCautions(
          checklist,
          group.category,
          { groupIndex, checklistIndex },
          settings,
        ),
      );
    });
  });
  return cautions;
}

interface ChecklistLocation {
  groupIndex: number;
  checklistIndex: number;
}

function findChecklistCautions(
  { items }: Checklist,
  category: Category,
  location: ChecklistLocation,
  settings: GuidanceSettings,
): GuidanceCaution[] {
  const cautions: GuidanceCaution[] = [];
  const checks = items.filter((item) => item.type === ItemType.Challenge);
  if (settings.maxChecks !== undefined && checks.length > settings.maxChecks) {
    cautions.push({
      code: CautionCode.LongChecklist,
      ...location,
      checkCount: checks.length,
    });
  }
  const memoryItemCount = checks.filter(({ memory }) => memory).length;
  if (
    settings.maxMemoryItems !== undefined &&
    memoryItemCount > settings.maxMemoryItems
  ) {
    cautions.push({
      code: CautionCode.TooManyMemoryItems,
      ...location,
      memoryItemCount,
    });
  }

  const isStatusless =
    settings.statuslessResponses === undefined
      ? () => false
      : buildStatuslessTest(settings.statuslessResponses);
  const isValueChallenge =
    settings.valueChallenges === undefined
      ? undefined
      : buildChallengeTest(settings.valueChallenges);
  const hasResponses = checks.some(({ response }) => response !== undefined);
  const lastActionIndex = findLastIndex(
    items,
    (item) => item.type === ItemType.Challenge,
  );
  const isTrailing = items
    .slice(lastActionIndex + 1)
    .every((item) => item.type === ItemType.Blank || isCautionary(item));
  let hasPlainCheck = false;
  let isMemoryOrderReported = false;

  items.forEach((item, itemIndex) => {
    const at = { ...location, itemIndex };
    if (item.type === ItemType.Challenge) {
      if (item.memory && hasPlainCheck && !isMemoryOrderReported) {
        cautions.push({ code: CautionCode.MemoryItemsNotFirst, ...at });
        isMemoryOrderReported = true;
      }
      hasPlainCheck ||= item.memory === undefined;
      // Where something is wrong, a gauge is read to find what, and no value is known beforehand.
      const needsValue =
        category === Category.Normal &&
        isValueChallenge?.(item.challenge) &&
        !isAnsweredElsewhere(item, items, itemIndex);
      if (item.response === undefined) {
        if (hasResponses && needsValue) {
          cautions.push({ code: CautionCode.MissingResponse, ...at });
        }
      } else if (
        (needsValue || isValueChallenge === undefined) &&
        isStatusless(item.response)
      ) {
        cautions.push({ code: CautionCode.StatuslessResponse, ...at });
      }
      return;
    }
    if (!isCautionary(item)) {
      return;
    }
    const previous = items[itemIndex - 1];
    if (
      previous?.type === ItemType.Challenge &&
      !previous.centered &&
      !item.centered &&
      (item.indent ?? 0) > (previous.indent ?? 0)
    ) {
      cautions.push({
        code: CautionCode.CautionAfterAction,
        ...at,
        actionIndex: itemIndex - 1,
      });
    } else if (
      lastActionIndex >= 0 &&
      itemIndex > lastActionIndex &&
      isTrailing
    ) {
      cautions.push({
        code: CautionCode.CautionAfterAction,
        ...at,
        actionIndex: lastActionIndex,
      });
    }
  });

  const last =
    items[findLastIndex(items, (item) => item.type !== ItemType.Blank)];
  if (
    settings.completionPhrases !== undefined &&
    last !== undefined &&
    !hasPhrase(last, settings.completionPhrases)
  ) {
    cautions.push({ code: CautionCode.NoCompletionLine, ...location });
  }
  return cautions;
}

function findLastIndex<T>(
  values: readonly T[],
  isWanted: (value: T) => boolean,
): number {
  for (let index = values.length - 1; index >= 0; index -= 1) {
    if (isWanted(values[index] as T)) {
      return index;
    }
  }
  return -1;
}

function isCautionary(
  item: ChecklistItem,
): item is Extract<
  ChecklistItem,
  { type: ItemType.Caution | ItemType.Warning }
> {
  return item.type === ItemType.Caution || item.type === ItemType.Warning;
}

/** Folded, with one space between words and no full stop at the end. */
function normalizeWords(text: string): string {
  return foldText(text).replace(/\s+/gu, ' ').trim().replace(/\.$/u, '');
}

/** What parts a response: `&`, a comma, `/` or the English "and". */
const SEPARATOR = new RegExp(
  `\\s*(?:[&,\u060C/]|\\b(?:${andWords.en.join('|')})\\b)\\s*`,
  'iu',
);
const [ARABIC_AND] = andWords.ar;

/** Where the word after an Arabic "and" starts, whether attached to it or not. Undefined when there is no "and" at the index. */
function skipArabicAnd(text: string, index: number): number | undefined {
  if (!text.startsWith(ARABIC_AND, index)) {
    return undefined;
  }
  const end = index + ARABIC_AND.length;
  return text[end] === ' ' ? end + 1 : end;
}

/** Whether a response is only the given words, joined by `&`, `and`, `و`, a comma or `/`. */
function buildStatuslessTest(
  responses: readonly string[],
): (response: string) => boolean {
  const statusless = new Set(responses.map(normalizeWords));
  const isStatusless = (part: string): boolean => {
    // A word can start with the letter that is the Arabic "and", so it is tried with it and without.
    const starts = new Set([0, skipArabicAnd(part, 0) ?? 0]);
    for (const start of starts) {
      for (const words of statusless) {
        const end = start + words.length;
        if (!part.startsWith(words, start)) {
          continue;
        }
        if (end === part.length) {
          return true;
        }
        const next =
          part[end] === ' ' ? skipArabicAnd(part, end + 1) : undefined;
        if (next !== undefined) {
          starts.add(next);
        }
      }
    }
    return false;
  };
  return (response) => {
    const parts = response
      .split(SEPARATOR)
      .map(normalizeWords)
      .filter((part) => part !== '');
    return parts.length > 0 && parts.every(isStatusless);
  };
}

/** Folded, with one space between words and nothing else but letters and digits. */
function listWords(text: string): string {
  return foldText(text)
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

/** Whether a challenge holds one of the names from the start of a word, or after an attached Arabic "and". What follows the name is not looked at, so "Altimeter" is in "Altimeters". */
function buildChallengeTest(
  names: readonly string[],
): (challenge: string) => boolean {
  const starts = names
    .map(listWords)
    // A name of marks alone folds to nothing, which every challenge holds.
    .filter((name) => name !== '')
    .flatMap((name) => [` ${name}`, ` ${ARABIC_AND}${name}`]);
  return (challenge) => {
    const words = ` ${listWords(challenge)}`;
    return starts.some((start) => words.includes(start));
  };
}

/** Whether a challenge has its value in its own words or on the lines under it, or is a heading. */
function isAnsweredElsewhere(
  item: Extract<ChecklistItem, { type: ItemType.Challenge }>,
  items: readonly ChecklistItem[],
  itemIndex: number,
): boolean {
  // The number in "V1" is part of the name.
  if (item.centered || /(?<![\p{L}\p{N}])\p{N}/u.test(item.challenge)) {
    return true;
  }
  for (let index = itemIndex + 1; index < items.length; index++) {
    const next = items[index];
    if (next && next.type !== ItemType.Blank && !isCautionary(next)) {
      return (next.indent ?? 0) > (item.indent ?? 0);
    }
  }
  return false;
}

/** Whether an item's text holds one of the phrases as whole words, folded. */
function hasPhrase(item: ChecklistItem, phrases: readonly string[]): boolean {
  const text = foldText(
    item.type === ItemType.Blank
      ? ''
      : item.type === ItemType.Challenge
        ? `${item.challenge} ${item.response ?? ''}`
        : item.text,
  );
  return phrases.some((phrase) => {
    const words = foldText(phrase)
      .trim()
      .split(/\s+/u)
      .map((word) => word.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&'))
      .join('\\s+');
    return new RegExp(
      `(?<![\\p{L}\\p{N}])${words}(?![\\p{L}\\p{N}])`,
      'u',
    ).test(text);
  });
}

/** Folded, with nothing but letters and digits. */
function compact(text: string): string {
  return foldText(text).replace(/[^\p{L}\p{N}]/gu, '');
}

/** The same with the signs that change what a value says, "> 85" is not "85", and the asterisk that marks a step, as for the second engine. */
function buildSpellingKey(text: string): string {
  return foldText(text)
    .replace(/<=/gu, '≤')
    .replace(/>=/gu, '≥')
    .replace(/\+\/-/gu, '±')
    .replace(/[^\p{L}\p{N}<>≤≥=±*]/gu, '');
}

/** The ids of the phases no checklist is for. A checklist is for the phase whose title it holds, the longest when it holds several. */
function findMissingPhases(
  file: ChecklistFile,
  phases: readonly GuidancePhase[],
): string[] {
  const covered = new Set<GuidancePhase>();
  for (const group of file.groups) {
    for (const checklist of group.checklists) {
      const title = compact(checklist.title);
      let best: { phase: GuidancePhase; length: number } | undefined;
      for (const phase of phases) {
        if (phase.category !== group.category) {
          continue;
        }
        if (phase.titles.length === 0) {
          covered.add(phase);
          continue;
        }
        for (const phaseTitle of phase.titles.map(compact)) {
          if (
            title.includes(phaseTitle) &&
            phaseTitle.length > (best?.length ?? 0)
          ) {
            best = { phase, length: phaseTitle.length };
          }
        }
      }
      if (best) {
        covered.add(best.phase);
      }
    }
  }
  return phases.filter((phase) => !covered.has(phase)).map(({ id }) => id);
}

/** The challenges or responses of a file written more than one way, each with its spellings in the file's order. */
function findSpellings(
  file: ChecklistFile,
  part: 'challenge' | 'response',
): Spelling[][] {
  const byKey = new Map<string, Map<string, ItemLocation[]>>();
  file.groups.forEach((group, groupIndex) => {
    group.checklists.forEach((checklist, checklistIndex) => {
      checklist.items.forEach((item, itemIndex) => {
        const text = item.type === ItemType.Challenge ? item[part] : undefined;
        if (text === undefined || compact(text) === '') {
          return;
        }
        const key = buildSpellingKey(text);
        const spellings = byKey.get(key) ?? new Map<string, ItemLocation[]>();
        byKey.set(key, spellings);
        const items = spellings.get(text) ?? [];
        spellings.set(text, items);
        items.push({ groupIndex, checklistIndex, itemIndex });
      });
    });
  });
  return [...byKey.values()]
    .filter((spellings) => spellings.size > 1)
    .map((spellings) =>
      [...spellings].map(([text, items]) => ({ text, items })),
    );
}
