import { describe, expect, it } from 'vitest';

import {
  Category,
  type ChecklistFile,
  ItemType,
  ParseStatus,
  nclExtension,
  parseChecklistFile,
  writeNclFile,
} from '@/checklists.js';

const file: ChecklistFile = {
  formatVersion: 1,
  metadata: { makeAndModel: 'Trainer' },
  groups: [
    {
      title: 'Normal',
      category: Category.Normal,
      checklists: [
        {
          title: 'Before takeoff',
          items: [
            {
              type: ItemType.Challenge,
              challenge: 'Mixture',
              response: 'RICH',
            },
          ],
        },
      ],
    },
  ],
};

describe('parseChecklistFile', () => {
  it('parses a valid file', () => {
    expect(parseChecklistFile(file)).toEqual({
      status: ParseStatus.Parsed,
      file,
      hasErrors: false,
    });
  });

  it('parses what JSON.parse returns', () => {
    const input: unknown = JSON.parse(JSON.stringify(file));
    expect(parseChecklistFile(input)).toEqual({
      status: ParseStatus.Parsed,
      file,
      hasErrors: false,
    });
  });

  it('marks a parsed file with no groups as having errors', () => {
    const result = parseChecklistFile({ ...file, groups: [] });
    expect(result.status).toBe(ParseStatus.Parsed);
    expect(result.status === ParseStatus.Parsed && result.hasErrors).toBe(true);
  });

  it('leaves a file with only warnings without errors', () => {
    const result = parseChecklistFile({
      ...file,
      groups: [{ title: 'Normal', category: Category.Normal, checklists: [] }],
    });
    expect(result.status === ParseStatus.Parsed && result.hasErrors).toBe(
      false,
    );
  });

  it('reports a newer format version before anything else', () => {
    expect(parseChecklistFile({ formatVersion: 2, nothing: 'else' })).toEqual({
      status: ParseStatus.UnsupportedFormatVersion,
      formatVersion: 2,
    });
  });

  it('rejects a format version that is not a newer integer', () => {
    for (const formatVersion of [0, 1.5, 2.5, '2', null]) {
      expect(parseChecklistFile({ ...file, formatVersion }).status).toBe(
        ParseStatus.Invalid,
      );
    }
  });

  it('rejects a file the schema rejects, with the error', () => {
    const result = parseChecklistFile({ ...file, groups: 'none' });
    expect(result.status).toBe(ParseStatus.Invalid);
    expect(
      result.status === ParseStatus.Invalid && result.error.issues[0]?.path,
    ).toEqual(['groups']);
  });

  it('never throws on input that is not an object', () => {
    for (const input of [undefined, null, 1, 'text', [], true]) {
      expect(parseChecklistFile(input).status).toBe(ParseStatus.Invalid);
    }
  });
});

describe('writeNclFile', () => {
  it('writes the JSON on one line in UTF-8, named with the stem given', () => {
    const shared: ChecklistFile = {
      ...file,
      id: 'club',
      metadata: { ...file.metadata, description: 'Révision 2' },
    };
    const { bytes, fileName } = writeNclFile(shared, 'N12345');
    expect(fileName).toBe('N12345.ncl');
    expect(nclExtension).toBe('.ncl');
    const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    expect(text).not.toContain('\n');
    expect(parseChecklistFile(JSON.parse(text))).toEqual({
      status: ParseStatus.Parsed,
      file: shared,
      hasErrors: false,
    });
  });
});
