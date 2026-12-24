import { Severity, hasChecklistErrors } from '@/checklist-problems.js';
import type { RenderedFile } from '@/formats/rendered-file.js';
import {
  decodeLines,
  groupChecklists,
  readItem,
} from '@/formats/text-reading.js';
import { renderChecklists } from '@/formats/text-rendering.js';
import { trimLine } from '@/invisible-characters.js';
import {
  type ChecklistReadProblem,
  type ReadChecklistResult,
  ReadCode,
} from '@/read-problems.js';
import {
  type ChecklistFile,
  checklistFormatVersion,
} from '@/schemas/checklist-file.js';
import {
  type ChecklistFormat,
  Destination,
  Format,
} from '@/schemas/checklist-format.js';
import { ItemType } from '@/schemas/checklist-item.js';
import type { Checklist } from '@/schemas/checklist.js';
import {
  GrtKeyword,
  type ReadOptions,
  type WriteOptions,
} from '@/schemas/format-options.js';

/** GRT. Its manuals give no line length. */
export const grtFormat: ChecklistFormat = {
  id: Format.Grt,
  destination: Destination.Aircraft,
  extension: '.txt',
  fileName: 'CHECKLIST.txt',
  metadataFields: [],
  carriesGroups: false,
  carriesEmptyChecklists: false,
  itemTypes: [ItemType.Challenge],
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
  options: WriteOptions,
): RenderedFile {
  const { grtKeyword = GrtKeyword.List } = options;
  const { checklists, losses } = renderChecklists(file, grtFormat, options);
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
    if (trimLine(raw) === '') {
      continue;
    }
    const listed = LIST.exec(raw)?.[1];
    const shown = ITEM.exec(raw)?.[1];
    if (listed !== undefined) {
      const title = trimLine(listed);
      checklist = title === '' ? undefined : { title, items: [] };
      if (checklist) {
        checklists.push(checklist);
      } else {
        problems.push({
          code: ReadCode.MissingText,
          severity: Severity.Error,
          line,
        });
      }
    } else if (shown === undefined) {
      problems.push({
        code: ReadCode.UnreadableLine,
        severity: Severity.Error,
        line,
      });
    } else if (checklist) {
      checklist.items.push(readItem(shown, line, problems));
    } else if (trimLine(shown) !== '') {
      problems.push({
        code: ReadCode.LineOutsideChecklist,
        severity: Severity.Error,
        line,
      });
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
