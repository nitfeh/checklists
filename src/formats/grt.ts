import { hasChecklistErrors } from '@/checklist-problems.js';
import type { RenderedFile } from '@/formats/rendered-file.js';
import {
  decodeLines,
  groupChecklists,
  readItem,
} from '@/formats/text-reading.js';
import { renderChecklists } from '@/formats/text-rendering.js';
import type {
  ChecklistReadProblem,
  ReadChecklistResult,
} from '@/read-problems.js';
import {
  type ChecklistFile,
  checklistFormatVersion,
} from '@/schemas/checklist-file.js';
import type { ChecklistFormat } from '@/schemas/checklist-format.js';
import type { Checklist } from '@/schemas/checklist.js';
import type { ReadOptions, WriteOptions } from '@/schemas/format-options.js';

/** GRT. Its manuals give no line length. */
export const grtFormat: ChecklistFormat = {
  id: 'grt',
  destination: 'aircraft',
  extension: '.txt',
  fileName: 'CHECKLIST.txt',
  metadataFields: [],
  carriesGroups: false,
  carriesEmptyChecklists: false,
  itemTypes: ['challenge'],
  carriesIndent: false,
  carriesCentering: false,
  carriesMemory: false,
  widths: [],
  characters: { excluded: '', added: '' },
};

const LIST = /^\s*(?:check)?list(?![\p{L}\p{N}])\s?(.*)$/iu;
const ITEM = /^\s*item(?![\p{L}\p{N}])\s?(.*)$/iu;

/** Whether a line starts a checklist, with either keyword. */
export function isGrtListLine(line: string): boolean {
  return LIST.test(line);
}

/** Lays out a checklist file for GRT. */
export function renderGrtFile(
  file: ChecklistFile,
  { width, grtKeyword = 'LIST' }: WriteOptions,
): RenderedFile {
  const { checklists, losses } = renderChecklists(file, grtFormat, width);
  return {
    contents: checklists
      .map(({ title, lines }) =>
        [`${grtKeyword} ${title}`, ...lines.map((line) => `ITEM ${line}`)]
          .map((line) => `${line}\r\n`)
          .join(''),
      )
      .join('\r\n'),
    losses,
  };
}

/** Reads a GRT checklist file of `LIST …` or `CHECKLIST …` lines, each followed by its `ITEM …` lines. Empty lines are passed over. */
export function readGrt(
  bytes: Uint8Array,
  options: ReadOptions,
): ReadChecklistResult {
  const problems: ChecklistReadProblem[] = [];
  const checklists: Checklist[] = [];
  let checklist: Checklist | undefined;

  for (const [index, raw] of decodeLines(bytes).lines.entries()) {
    const line = index + 1;
    if (raw.trim() === '') {
      continue;
    }
    const title = LIST.exec(raw)?.[1]?.trim();
    const shown = ITEM.exec(raw)?.[1];
    if (title !== undefined) {
      checklist = title === '' ? undefined : { title, items: [] };
      if (checklist) {
        checklists.push(checklist);
      } else {
        problems.push({ code: 'missingText', severity: 'error', line });
      }
    } else if (shown === undefined) {
      problems.push({ code: 'unreadableLine', severity: 'error', line });
    } else if (checklist) {
      checklist.items.push(readItem(shown, line, problems));
    } else if (shown.trim() !== '') {
      problems.push({ code: 'lineOutsideChecklist', severity: 'error', line });
    }
  }

  return {
    file: {
      formatVersion: checklistFormatVersion,
      metadata: {},
      groups: groupChecklists(checklists, options),
    },
    problems,
    hasErrors: hasChecklistErrors(problems),
  };
}
