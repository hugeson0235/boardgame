import type { LocalizedText } from '@boardgame/platform-core';

export const INDUSTRY_NAMES = {
  cotton: { en: 'Cotton Mill', ko: '방직소' },
  manufacturer: { en: 'Manufacturer', ko: '제조 공장' },
  pottery: { en: 'Pottery', ko: '도예 공방' },
  coal: { en: 'Coal Mine', ko: '탄광' },
  iron: { en: 'Iron Works', ko: '제철소' },
  brewery: { en: 'Brewery', ko: '양조장' },
} satisfies Record<string, LocalizedText>;

export type Industry = keyof typeof INDUSTRY_NAMES;
export const INDUSTRIES = Object.keys(INDUSTRY_NAMES) as Industry[];
export const ERA_NAMES = {
  canal: { en: 'Canal Era', ko: '운하 시대' },
  rail: { en: 'Rail Era', ko: '철도 시대' },
};
export type Era = keyof typeof ERA_NAMES;
export type PlayerCount = 2 | 3 | 4;
