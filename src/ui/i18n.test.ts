import { afterEach, describe, expect, it } from 'vitest';
import { en } from './strings/en.ts';
import { vi } from './strings/vi.ts';
import { format, locale, money, numberText, onLocaleChange, setLocale, t } from './i18n.ts';

describe('language files', () => {
  it('give every key a non-empty text in both languages', () => {
    expect(Object.keys(en).sort()).toEqual(Object.keys(vi).sort());
    for (const [key, value] of Object.entries(vi)) {
      expect(value, key).not.toBe('');
      expect(en[key as keyof typeof en], key).not.toBe('');
    }
  });

  it('keep the same placeholders in both languages', () => {
    const placeholders = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(',');
    for (const key of Object.keys(vi) as (keyof typeof vi)[]) {
      expect(placeholders(en[key]), key).toBe(placeholders(vi[key]));
    }
  });
});

describe('format', () => {
  it('fills named placeholders and leaves a missing one visible', () => {
    expect(format('Giá {price}. Bạn có {cash}.', { price: 340, cash: '1.500 tr' })).toBe('Giá 340. Bạn có 1.500 tr.');
    expect(format('Hi {name}', {})).toBe('Hi {name}');
  });
});

describe('money and language switch', () => {
  afterEach(() => setLocale('vi'));

  it('is Vietnamese by default and writes money with dot grouping', () => {
    expect(locale()).toBe('vi');
    expect(money(1500)).toBe('1.500 tr');
    expect(numberText(12000)).toBe('12.000');
  });

  it('switches to English with comma grouping and tells listeners', () => {
    let calls = 0;
    const stop = onLocaleChange(() => (calls += 1));
    setLocale('en');
    expect(locale()).toBe('en');
    expect(money(1500)).toBe('1,500 tr');
    expect(t('actRoll')).toBe('Roll dice');
    expect(calls).toBe(1);
    stop();
    setLocale('vi');
    expect(calls).toBe(1);
  });
});
