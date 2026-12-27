import { CITIES, type CityId } from './board.js';
import { INDUSTRY_NAMES, type Industry, type PlayerCount } from './i18n.js';

export type LocationCard = { id: string; type: 'location'; locationId: CityId; minPlayers: PlayerCount };
export type IndustryCard = { id: string; type: 'industry'; industries: Industry[]; minPlayers: PlayerCount };
export type WildCard = { id: string; type: 'wild-location' } | { id: string; type: 'wild-industry' };
export type MainCard = LocationCard | IndustryCard;
export type Card = MainCard | WildCard;

const COPIES: Record<CityId, number> = {
  birmingham: 3, coventry: 3, coalbrookdale: 3, derby: 3, 'stoke-on-trent': 3,
  belper: 2, leek: 2, stone: 2, uttoxeter: 2, stafford: 2, 'burton-on-trent': 2,
  cannock: 2, dudley: 2, kidderminster: 2, wolverhampton: 2, worcester: 2,
  tamworth: 1, walsall: 1, nuneaton: 1, redditch: 1,
};
function industryCards(industries: Industry[], ...minimums: PlayerCount[]): IndustryCard[] {
  return minimums.map((minPlayers, i) => ({
    id: `industry-${industries.join('-')}-${i + 1}`, type: 'industry', industries, minPlayers,
  }));
}
export const MAIN_DECK: MainCard[] = [
  ...CITIES.flatMap(({ id, minPlayers }) =>
    Array.from({ length: COPIES[id] }, (_, i): LocationCard => ({
      id: `location-${id}-${i + 1}`, type: 'location', locationId: id,
      minPlayers: id === 'uttoxeter' && i === 1 ? 4 : minPlayers,
    })),
  ),
  ...industryCards(['iron'], 2, 2, 2, 2),
  ...industryCards(['coal'], 2, 2, 4),
  ...industryCards(['pottery'], 2, 2, 4),
  ...industryCards(['brewery'], 2, 2, 2, 2, 2),
  ...industryCards(['cotton', 'manufacturer'], 3, 3, 3, 3, 3, 3, 4, 4),
];
function wildCards(type: WildCard['type']): WildCard[] {
  return Array.from({ length: 4 }, (_, i) => ({ id: `${type}-${i + 1}`, type }));
}
export const WILD_LOCATION_CARDS = wildCards('wild-location');
export const WILD_INDUSTRY_CARDS = wildCards('wild-industry');
export const ALL_CARDS: Card[] = [...MAIN_DECK, ...WILD_LOCATION_CARDS, ...WILD_INDUSTRY_CARDS];

export function cardName(card: Card) {
  switch (card.type) {
    case 'location': return CITIES.find(c => c.id === card.locationId)!.name;
    case 'industry': return {
      en: card.industries.map(i => INDUSTRY_NAMES[i].en).join(' / '),
      ko: card.industries.map(i => INDUSTRY_NAMES[i].ko).join(' / '),
    };
    case 'wild-location': return { en: 'Wild Location', ko: '만능 지역' };
    case 'wild-industry': return { en: 'Wild Industry', ko: '만능 산업' };
  }
}
