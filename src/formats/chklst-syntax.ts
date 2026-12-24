import { Severity, hasChecklistErrors } from '@/checklist-problems.js';
import {
  decodeLines,
  groupChecklists,
  readItem,
} from '@/formats/text-reading.js';
import type { RenderedChecklist } from '@/formats/text-rendering.js';
import { trimLine } from '@/invisible-characters.js';
import {
  type ChecklistReadProblem,
  type ReadChecklistResult,
  ReadCode,
} from '@/read-problems.js';
import { checklistFormatVersion } from '@/schemas/checklist-file.js';
import type { Checklist } from '@/schemas/checklist.js';
import type { ReadOptions } from '@/schemas/format-options.js';

const ENTRY = /^\s*CHKLST(\d+)\.(?:TITLE|LINE(\d+))\s*(?:, ?(.*))?$/iu;

/** Whether a line is a checklist's title or one of its lines. */
export function isChklstEntry(line: string): boolean {
  return ENTRY.test(line);
}

/** What stands in front of a line's text. Checklists count from 0 and lines from 1; line 0 is the title. */
export function formatChklstPrefix(
  checklistNumber: number,
  lineNumber: number,
): string {
  const name = lineNumber === 0 ? 'TITLE' : `LINE${lineNumber}`;
  return `CHKLST${checklistNumber}.${name}, `;
}

/** Writes checklists as `CHKLST0.TITLE, …` and `CHKLST0.LINE1, …` lines, with CRLF line ends and an empty line between checklists. */
export function formatChklst(checklists: readonly RenderedChecklist[]): string {
  return checklists
    .map(({ title, lines }, checklistNumber) =>
      [title, ...lines]
        .map((text, lineNumber) => {
          const prefix = formatChklstPrefix(checklistNumber, lineNumber);
          return `${(prefix + text).trimEnd()}\r\n`;
        })
        .join(''),
    )
    .join('\r\n');
}

/** Reads a file of `CHKLST0.TITLE, …` and `CHKLST0.LINE1, …` lines. Empty lines and those that start with `#` are passed over. */
export function readChklst(
  bytes: Uint8Array,
  options: ReadOptions,
  { mustBeUtf8 }: { mustBeUtf8: boolean },
): ReadChecklistResult {
  const { lines, invalidLine } = decodeLines(bytes);
  const problems: ChecklistReadProblem[] = [];
  const checklists: Checklist[] = [];
  let checklist: Checklist | undefined;
  let checklistNumber = -1;
  let lineNumber = 0;

  for (const [index, raw] of lines.entries()) {
    const line = index + 1;
    if (mustBeUtf8 && line === invalidLine) {
      problems.push({
        code: ReadCode.NotUtf8,
        severity: Severity.Warning,
        line,
      });
    }
    if (trimLine(raw) === '' || raw.startsWith('#')) {
      continue;
    }
    const entry = ENTRY.exec(raw);
    if (!entry) {
      problems.push({
        code: ReadCode.UnreadableLine,
        severity: Severity.Error,
        line,
      });
      continue;
    }
    const number = Number(entry[1]);
    const shown = entry[3] ?? '';

    if (entry[2] === undefined) {
      if (number !== checklistNumber + 1) {
        problems.push({
          code: ReadCode.ChecklistOutOfOrder,
          severity: Severity.Warning,
          line,
        });
      }
      checklistNumber = number;
      lineNumber = 0;
      const title = trimLine(shown);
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
      continue;
    }

    if (!checklist || number !== checklistNumber) {
      if (trimLine(shown) !== '') {
        problems.push({
          code: ReadCode.LineOutsideChecklist,
          severity: Severity.Error,
          line,
        });
      }
      continue;
    }
    if (Number(entry[2]) !== lineNumber + 1) {
      problems.push({
        code: ReadCode.LineOutOfOrder,
        severity: Severity.Warning,
        line,
      });
    }
    lineNumber = Number(entry[2]);
    checklist.items.push(readItem(shown, line, problems));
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
