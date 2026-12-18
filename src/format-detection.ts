import { nclExtension } from '@/checklist-file.js';
import { listFormats } from '@/checklist-formats.js';
import { parseChecklistText } from '@/checklist-text.js';
import { isChklstEntry } from '@/formats/chklst-syntax.js';
import { isForeflightFile } from '@/formats/foreflight.js';
import { hasGarminAceSignature } from '@/formats/garmin-ace.js';
import { isGrtListLine } from '@/formats/grt.js';
import { hasGzipSignature } from '@/formats/gzip.js';
import { decodeLines } from '@/formats/text-reading.js';
import type { ChecklistFormatId } from '@/schemas/checklist-format.js';

/** A format a file is read from: another tool's, this package's own checklist file (`checklistFile`, its JSON), or checklist text (`checklistText`). */
export type DetectedFormat =
  ChecklistFormatId | 'checklistFile' | 'checklistText';

/**
 * Finds a file's format from its bytes, then from its name. Undefined when neither tells. Never rejects.
 *
 * - A `CHKLST0.TITLE, …` file is `afs` when its name ends in `.AFD`, in any case, and `dynonSkyview` otherwise: the two are written alike.
 * - A file whose bytes are no format's is taken for the format its name's extension belongs to, when only one format has that extension, so its reader can say what is wrong with it. A `.ncl` is `checklistFile`.
 */
export async function detectFormat(
  bytes: Uint8Array,
  fileName?: string,
): Promise<DetectedFormat | undefined> {
  const extension = findExtension(fileName);
  if (hasGarminAceSignature(bytes)) {
    return 'garminAce';
  }
  if (hasGzipSignature(bytes)) {
    return 'garminPilot';
  }

  const { lines } = decodeLines(bytes);
  const firstEntry = lines.find(
    (line) => line.trim() !== '' && !line.startsWith('#'),
  );
  if (firstEntry !== undefined && isChklstEntry(firstEntry)) {
    return extension === '.afd' ? 'afs' : 'dynonSkyview';
  }
  const firstLine = lines.find((line) => line.trim() !== '');
  if (firstLine !== undefined && isGrtListLine(firstLine)) {
    return 'grt';
  }

  const text = decodeUtf8(bytes);
  if (text !== undefined && isChecklistFileJson(text)) {
    return 'checklistFile';
  }
  if (text !== undefined && isChecklistText(text)) {
    return 'checklistText';
  }
  if (await isForeflightFile(bytes)) {
    return 'foreflight';
  }
  if (extension === nclExtension) {
    return 'checklistFile';
  }
  return extension === undefined
    ? undefined
    : formatsByExtension().get(extension);
}

function findExtension(fileName: string | undefined): string | undefined {
  const dot = fileName?.lastIndexOf('.') ?? -1;
  return fileName !== undefined && dot !== -1
    ? fileName.slice(dot).toLowerCase()
    : undefined;
}

/** Each extension that only one format has, in lower case. */
function formatsByExtension(): Map<string, ChecklistFormatId> {
  const formats = new Map<string, ChecklistFormatId>();
  const shared = new Set<string>();
  for (const { id, extension } of listFormats()) {
    const key = extension.toLowerCase();
    if (formats.has(key)) {
      shared.add(key);
    }
    formats.set(key, id);
  }
  for (const key of shared) {
    formats.delete(key);
  }
  return formats;
}

function decodeUtf8(bytes: Uint8Array): string | undefined {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return undefined;
  }
}

/** A JSON object with a `formatVersion`, whatever else it holds: `parseChecklistFile` says what is wrong with the rest. */
function isChecklistFileJson(text: string): boolean {
  try {
    const json: unknown = JSON.parse(text);
    return (
      typeof json === 'object' &&
      json !== null &&
      !Array.isArray(json) &&
      'formatVersion' in json
    );
  } catch {
    return false;
  }
}

/** Text with a group or a metadata line in it. */
function isChecklistText(text: string): boolean {
  const { file } = parseChecklistText(text);
  return file.groups.length > 0 || Object.keys(file.metadata).length > 0;
}
