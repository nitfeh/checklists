import { describe, expect, it } from 'vitest';

import {
  type ChecklistItem,
  ItemType,
  checklistItemSchema,
  lineSchema,
  maxIndent,
} from '@/checklists.js';

describe('lineSchema', () => {
  it('accepts one line of text', () => {
    expect(lineSchema.parse('Carburetor Heat')).toBe('Carburetor Heat');
    expect(lineSchema.parse('x')).toBe('x');
  });

  it('rejects an empty line', () => {
    expect(lineSchema.safeParse('').success).toBe(false);
  });

  it('rejects a line of only invisible characters', () => {
    for (const line of ['\u200E', '\u200F \u061C', '\u202E', '\u200B']) {
      expect(lineSchema.safeParse(line).success).toBe(false);
    }
    expect(lineSchema.parse('\u200FON')).toBe('\u200FON');
  });

  it('rejects a space at either end', () => {
    expect(lineSchema.safeParse(' Mixture').success).toBe(false);
    expect(lineSchema.safeParse('Mixture ').success).toBe(false);
    expect(lineSchema.safeParse('\tMixture').success).toBe(false);
  });

  it('rejects a line break', () => {
    expect(lineSchema.safeParse('Mixture\nRICH').success).toBe(false);
    expect(lineSchema.safeParse('Mixture\r\nRICH').success).toBe(false);
    expect(lineSchema.safeParse('Mixture RICH').success).toBe(false);
  });
});

describe('checklistItemSchema', () => {
  it('accepts every type of item', () => {
    const items: ChecklistItem[] = [
      { type: ItemType.Challenge, challenge: 'Mixture', response: 'RICH' },
      { type: ItemType.Challenge, challenge: 'Takeoff briefing' },
      { type: ItemType.Title, text: 'Engine' },
      { type: ItemType.Text, text: 'Both magnetos' },
      { type: ItemType.Note, text: 'Check the placard.' },
      { type: ItemType.Caution, text: 'Hot surface.' },
      { type: ItemType.Warning, text: 'Land as soon as possible.' },
      { type: ItemType.Blank },
    ];
    for (const item of items) {
      expect(checklistItemSchema.parse(item)).toEqual(item);
    }
  });

  it('accepts a memory challenge, and memory on no other type', () => {
    const memory = { type: 'challenge', challenge: 'Mixture', memory: true };
    expect(checklistItemSchema.parse(memory)).toEqual(memory);
    expect(
      checklistItemSchema.safeParse({ ...memory, memory: false }).success,
    ).toBe(false);
    expect(
      checklistItemSchema.safeParse({ type: 'note', text: 'A', memory: true })
        .success,
    ).toBe(false);
  });

  it('accepts an indent from 1 to the deepest', () => {
    expect(maxIndent).toBe(4);
    for (const indent of [1, 2, 3, 4]) {
      const item = { type: 'note', text: 'Check the placard.', indent };
      expect(checklistItemSchema.parse(item)).toEqual(item);
    }
  });

  it('rejects an indent of 0, one past the deepest, and a fraction', () => {
    for (const indent of [0, 5, 1.5]) {
      expect(
        checklistItemSchema.safeParse({ type: 'text', text: 'x', indent })
          .success,
      ).toBe(false);
    }
  });

  it('accepts a centered item and rejects centered: false', () => {
    const item = { type: 'title', text: 'Engine', centered: true };
    expect(checklistItemSchema.parse(item)).toEqual(item);
    expect(
      checklistItemSchema.safeParse({ ...item, centered: false }).success,
    ).toBe(false);
  });

  it('rejects an item both indented and centered', () => {
    expect(
      checklistItemSchema.safeParse({
        type: 'challenge',
        challenge: 'Mixture',
        indent: 1,
        centered: true,
      }).success,
    ).toBe(false);
  });

  it('rejects a blank item with a layout', () => {
    expect(
      checklistItemSchema.safeParse({ type: 'blank', indent: 1 }).success,
    ).toBe(false);
    expect(
      checklistItemSchema.safeParse({ type: 'blank', centered: true }).success,
    ).toBe(false);
  });

  it('rejects a misspelled key', () => {
    expect(
      checklistItemSchema.safeParse({
        type: 'challenge',
        challenge: 'Mixture',
        reponse: 'RICH',
      }).success,
    ).toBe(false);
  });

  it('rejects a challenge with no text and an empty response', () => {
    expect(
      checklistItemSchema.safeParse({ type: 'challenge', challenge: '' })
        .success,
    ).toBe(false);
    expect(
      checklistItemSchema.safeParse({
        type: 'challenge',
        challenge: 'Mixture',
        response: '',
      }).success,
    ).toBe(false);
  });

  it('rejects an unknown type', () => {
    expect(
      checklistItemSchema.safeParse({ type: 'memory', text: 'x' }).success,
    ).toBe(false);
  });
});
