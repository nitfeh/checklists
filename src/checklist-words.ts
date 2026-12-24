import { Section } from '@/export-losses.js';
import { trimLine } from '@/invisible-characters.js';
import type { ChecklistMetadata } from '@/schemas/checklist-file.js';
import { Category } from '@/schemas/checklist-group.js';
import { ItemType } from '@/schemas/checklist-item.js';
import { Language } from '@/schemas/language.js';
import { foldText } from '@/text-folding.js';

/** The forms a word is read in. The first of a language is the one written. */
type WordForms = Record<Language, readonly [string, ...string[]]>;

/** An item type spelled out in front of its text. */
export type KeywordType = ItemType.Note | ItemType.Caution | ItemType.Warning;

export const keywordWords: Record<KeywordType, WordForms> = {
  [ItemType.Note]: { en: ['NOTE'], ar: ['ملاحظة'] },
  [ItemType.Caution]: { en: ['CAUTION'], ar: ['تنبيه'] },
  [ItemType.Warning]: { en: ['WARNING'], ar: ['تحذير'] },
};

/** The keys of checklist text, in the order they are written. */
export const metadataWords: Record<keyof ChecklistMetadata, WordForms> = {
  name: { en: ['Name'], ar: ['الاسم'] },
  makeAndModel: { en: ['Aircraft'], ar: ['الطائرة'] },
  registration: { en: ['Registration'], ar: ['التسجيل'] },
  description: { en: ['Description'], ar: ['الوصف'] },
  manufacturer: {
    en: ['Manufacturer'],
    ar: ['الصانع', 'المصنع', 'الشركة المصنعة'],
  },
  copyright: { en: ['Copyright'], ar: ['حقوق النشر'] },
};

// In a title, a `-` is any dash, a space or nothing.

export const categoryWords: Record<Category, WordForms> = {
  [Category.Normal]: { en: ['normal'], ar: ['طبيعي', 'عادي', 'اعتيادي'] },
  [Category.Abnormal]: {
    en: ['abnormal', 'non-normal'],
    ar: ['غير اعتيادي', 'غير عادي', 'غير طبيعي', 'استثنائي'],
  },
  [Category.Emergency]: {
    en: ['emergency', 'emergencies'],
    ar: ['طوارئ', 'طارئ', 'اضطراري'],
  },
};

/** What is written in a tag. The Arabic is in the form it takes beside "الحالات". */
export const categoryTags: Record<Category, Record<Language, string>> = {
  [Category.Normal]: { en: 'normal', ar: 'طبيعية' },
  [Category.Abnormal]: { en: 'abnormal', ar: 'غير اعتيادية' },
  [Category.Emergency]: { en: 'emergency', ar: 'طوارئ' },
};

/** The sections of Garmin Pilot that a group's title can name. */
type NamedSection = Section.Preflight | Section.TakeoffCruise | Section.Landing;

export const sectionWords: Record<NamedSection, WordForms> = {
  [Section.Preflight]: { en: ['pre-flight'], ar: ['قبل الطيران'] },
  [Section.TakeoffCruise]: {
    en: ['take-off', 'cruise'],
    ar: ['الإقلاع', 'الطيران المستوي', 'الطيران المستقيم'],
  },
  [Section.Landing]: { en: ['landing'], ar: ['الهبوط'] },
};

/** The word that joins two others. Arabic writes it attached to the word after it. */
export const andWords: WordForms = { en: ['and'], ar: ['و'] };

function listForms<Meaning extends string>(
  words: Record<Meaning, WordForms>,
): { meaning: Meaning; form: string; isArabic: boolean }[] {
  return (Object.keys(words) as Meaning[]).flatMap((meaning) => [
    ...words[meaning].en.map((form) => ({ meaning, form, isArabic: false })),
    ...words[meaning].ar.map((form) => ({ meaning, form, isArabic: true })),
  ]);
}

/** Folded, with one space between words. */
function buildWordKey(text: string): string {
  return foldText(text).trim().replace(/\s+/gu, ' ');
}

function buildWordMap<Meaning extends string>(
  words: Record<Meaning, WordForms>,
): ReadonlyMap<string, Meaning> {
  return new Map(
    listForms(words).map(({ meaning, form }) => [buildWordKey(form), meaning]),
  );
}

const keywordTypes = buildWordMap(keywordWords);
const metadataFields = buildWordMap(metadataWords);

/** Whether a text is a keyword alone, without its colon. */
export function isKeyword(text: string): boolean {
  return keywordTypes.has(buildWordKey(text));
}

/** Parts a text that starts with a keyword and a colon into the type and what comes after. Undefined when it starts with none. */
export function splitKeyword(
  text: string,
): { type: KeywordType; text: string } | undefined {
  const colon = text.indexOf(':');
  const type =
    colon === -1
      ? undefined
      : keywordTypes.get(buildWordKey(text.slice(0, colon)));
  return type && { type, text: trimLine(text.slice(colon + 1)) };
}

/** Writes an item's text with its type in front, as `splitKeyword` reads it. */
export function spellKeyword(
  type: KeywordType,
  text: string,
  language: Language,
): string {
  return `${keywordWords[type][language][0]}: ${text}`;
}

/** The metadata field a key of checklist text sets. */
export function findMetadataField(
  key: string,
): keyof ChecklistMetadata | undefined {
  return metadataFields.get(buildWordKey(key));
}

/** What Arabic attaches to the front of a word: waw or feh, then beh, kaf or lam, and the article. */
const ARABIC_PREFIX =
  '[\\u0648\\u0641]?(?:[\\u0628\\u0643]?\\u0627\\u0644|\\u0644\\u0644|[\\u0628\\u0643\\u0644])?';
const ARABIC_ARTICLE = /^\u0627\u0644/u;
/** An adjective ends in yeh, and takes the feminine ending, folded to a heh. */
const YEH = '\u064A';

interface TitleWord<Meaning> {
  meaning: Meaning;
  inTitle: RegExp;
  alone: RegExp;
}

/** The forms of some words as patterns for a folded title, the longest first. */
function buildTitleWords<Meaning extends string>(
  words: Record<Meaning, WordForms>,
): TitleWord<Meaning>[] {
  return listForms(words)
    .sort((one, other) => other.form.length - one.form.length)
    .map(({ meaning, form, isArabic }) => {
      const key = buildWordKey(form);
      const pattern = isArabic
        ? key
            .split(' ')
            .map((word) => ARABIC_PREFIX + word.replace(ARABIC_ARTICLE, ''))
            .join('\\s+') + (key.endsWith(YEH) ? '\\u0647?' : '')
        : key.replaceAll('-', '[\\p{Pd}\\s]?');
      return {
        meaning,
        inTitle: new RegExp(
          `(?<![\\p{L}\\p{N}])${pattern}(?![\\p{L}\\p{N}])`,
          'gu',
        ),
        alone: new RegExp(`^${pattern}$`, 'u'),
      };
    });
}

const categoryTitleWords = buildTitleWords(categoryWords);
const sectionTitleWords = buildTitleWords(sectionWords);

/** What a title names, each once. A form that was found is taken out before a shorter one is looked for, so "non-normal" does not name "normal" too. */
function findInTitle<Meaning>(
  title: string,
  words: readonly TitleWord<Meaning>[],
): Meaning[] {
  const found = new Set<Meaning>();
  let rest = foldText(title);
  for (const { meaning, inTitle } of words) {
    const without = rest.replace(inTitle, '|');
    if (without !== rest) {
      found.add(meaning);
      rest = without;
    }
  }
  return [...found];
}

/** The categories a title names. */
export function findCategoriesInTitle(title: string): Category[] {
  return findInTitle(title, categoryTitleWords);
}

/** The Garmin Pilot sections a title names. */
export function findSectionsInTitle(title: string): NamedSection[] {
  return findInTitle(title, sectionTitleWords);
}

/** The category a tag names. Undefined when there is anything else in it. */
export function findCategoryInTag(tag: string): Category | undefined {
  const key = buildWordKey(tag);
  return categoryTitleWords.find(({ alone }) => alone.test(key))?.meaning;
}
