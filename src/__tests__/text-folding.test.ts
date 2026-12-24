import { describe, expect, it } from 'vitest';

import { foldText } from '@/checklists.js';

describe('foldText', () => {
  it.each([
    ['Fuel Pump', 'fuel pump'],
    ['Élevé', 'eleve'],
    ['İstanbul', 'istanbul'],
    ['ＦＵＥＬ', 'fuel'],
  ])('lowers the case and drops the marks of %s', (text, expected) => {
    expect(foldText(text)).toBe(expected);
  });

  it.each([
    ['مُغلَق', 'مغلق'],
    ['المولِّد', 'المولد'],
    ['اغـلاق', 'اغلاق'],
    ['إغلاق', 'اغلاق'],
    ['أ إ آ', 'ا ا ا'],
    ['ﻣﻐﻠﻖ', 'مغلق'],
    ['ﻻ', 'لا'],
  ])('writes %s as its bare letters', (text, expected) => {
    expect(foldText(text)).toBe(expected);
  });

  it.each([
    ['٣٠', '30'],
    ['۳۰', '30'],
    ['३०', '30'],
    ['３０', '30'],
    ['السرعة ٦٥', 'السرعه 65'],
  ])('writes the digits of %s in ASCII', (text, expected) => {
    expect(foldText(text)).toBe(expected);
  });

  it('drops direction marks and other format characters', () => {
    expect(foldText('\u200Fمغلق\u200E')).toBe('مغلق');
    expect(foldText('\u061CON\u202C')).toBe('on');
    expect(foldText('fuel\u00ADpump\u200D')).toBe('fuelpump');
  });

  it.each([
    ['مبنى', 'مبني'],
    ['مضخة', 'مضخه'],
    ['کتاب', 'كتاب'],
    ['یمین', 'يمين'],
  ])('takes %s and %s as one spelling', (one, other) => {
    expect(foldText(one)).toBe(foldText(other));
  });

  it('keeps a mark that is a letter of its word', () => {
    expect(foldText('กิน')).not.toBe(foldText('กัน'));
    expect(foldText('कि')).not.toBe(foldText('की'));
  });

  it('keeps two words apart', () => {
    expect(foldText('تحذير')).not.toBe(foldText('تنبيه'));
    expect(foldText('تحذير')).not.toBe(foldText('إنذار'));
  });

  it('keeps spaces and punctuation', () => {
    expect(foldText('Flaps,  10° — UP؟')).toBe('flaps,  10° — up؟');
  });

  it('gives its own result back unchanged', () => {
    for (const text of ['Élevé ٣٠', 'إغلاق المحرّك', 'ﻻ']) {
      expect(foldText(foldText(text))).toBe(foldText(text));
    }
  });
});
