import { useCallback } from 'react';
import {
  BUILD_LOCATIONS,
  CHARACTERS,
  INDUSTRY_NAMES,
  LINK_BY_ID,
  MERCHANT_LOCATIONS,
  type Industry,
  type LinkId,
  type LocationId,
} from '@boardgame/game-brass-birmingham';
import type { LocalizedText } from '@boardgame/platform-core';
import { useUiStore } from '../store/uiStore';
import { STRINGS, type StringKey } from './strings';

export type Locale = 'ko' | 'en';
export type { StringKey };
export type Vars = Record<string, string | number>;

export function translate(locale: Locale, key: StringKey, vars: Vars = {}): string {
  const text: string = STRINGS[key][locale === 'ko' ? 0 : 1];
  return text.replace(/\{(\w+)\}/g, (whole, name: string) => String(vars[name] ?? whole));
}

export type Translate = (key: StringKey, vars?: Vars) => string;

export function useT(): Translate {
  const locale = useUiStore((s) => s.locale);
  return useCallback((key, vars) => translate(locale, key, vars), [locale]);
}
export const useLocale = () => useUiStore((s) => s.locale);

const LOCATION_NAMES = new Map<string, LocalizedText>(
  [...BUILD_LOCATIONS, ...MERCHANT_LOCATIONS].map((l) => [l.id, l.name]),
);

export const locationName = (id: LocationId | string, locale: Locale) => LOCATION_NAMES.get(id)?.[locale] ?? id;
export const industryName = (industry: Industry, locale: Locale) => INDUSTRY_NAMES[industry][locale];
export const characterName = (id: string | null | undefined, locale: Locale) =>
  CHARACTERS.find((c) => c.id === id)?.name[locale] ?? null;

/** Korean mode keeps the English name printed on the physical board as a subtitle. */
export function bilingual(name: LocalizedText, locale: Locale): { primary: string; secondary: string | null } {
  return locale === 'ko' ? { primary: name.ko, secondary: name.en } : { primary: name.en, secondary: null };
}
export function bilingualLocation(id: string, locale: Locale) {
  return bilingual(LOCATION_NAMES.get(id) ?? { ko: id, en: id }, locale);
}

export const linkName = (id: LinkId, locale: Locale) =>
  LINK_BY_ID[id].endpoints.map((e) => locationName(e, locale)).join(' – ');

const ROMAN = ['0', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII'];
export const roman = (level: number) => ROMAN[level] ?? String(level);
export const tileName = (industry: Industry, level: number, locale: Locale) =>
  `${industryName(industry, locale)} ${roman(level)}`;
