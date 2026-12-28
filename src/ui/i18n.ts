// The interface language: Vietnamese by default, English on the switch, remembered in this browser.
// Strings come from strings/vi.ts and strings/en.ts only. Money is written as whole triệu đồng: "1.500 tr" in
// Vietnamese, "1,500 tr" in English.
import { en } from './strings/en.ts';
import { vi, type StringKey, type Strings } from './strings/vi.ts';

export type Locale = 'vi' | 'en';

const STORAGE_KEY = 'pho-phuong.locale';
const TABLES: Record<Locale, Strings> = { vi, en };
const NUMBER_TAGS: Record<Locale, string> = { vi: 'vi-VN', en: 'en-US' };

const listeners = new Set<() => void>();
let current: Locale = readStored() ?? 'vi';

function readStored(): Locale | null {
  try {
    const value = globalThis.localStorage?.getItem(STORAGE_KEY);
    return value === 'vi' || value === 'en' ? value : null;
  } catch {
    return null; // storage can be blocked; the default language still works
  }
}

export function locale(): Locale {
  return current;
}

/** Switches the language, remembers it, and tells the listeners so they can draw their text again. */
export function setLocale(next: Locale): void {
  if (next === current) return;
  current = next;
  try {
    globalThis.localStorage?.setItem(STORAGE_KEY, next);
  } catch {
    // not remembered; the switch still applies to this page
  }
  for (const listener of listeners) listener();
}

/** Calls `listener` after each change of language. Returns a function that stops the calls. */
export function onLocaleChange(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Fills {name} placeholders. A placeholder with no value is left as written, so a missing value shows up on screen. */
export function format(template: string, params: Readonly<Record<string, string | number>> = {}): string {
  return template.replace(/\{(\w+)\}/g, (match, name: string) => (name in params ? String(params[name]) : match));
}

/** The text for a key in the current language. */
export function t(key: StringKey, params?: Readonly<Record<string, string | number>>): string {
  return format(TABLES[current][key], params);
}

/** A whole number of triệu đồng, with the language's digit grouping and the unit: "1.500 tr" or "1,500 tr". */
export function money(tr: number): string {
  return `${new Intl.NumberFormat(NUMBER_TAGS[current]).format(tr)} ${t('moneyUnit')}`;
}

/** A plain whole number in the current language's grouping (no unit). */
export function numberText(value: number): string {
  return new Intl.NumberFormat(NUMBER_TAGS[current]).format(value);
}
