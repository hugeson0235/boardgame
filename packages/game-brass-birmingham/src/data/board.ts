import type { Industry, PlayerCount } from './i18n.js';

export type Region = 'teal' | 'blue' | 'red' | 'brown' | 'purple';

function city<T extends string>(
  id: T, en: string, ko: string, region: Region, ...slots: Industry[][]
) {
  const minPlayers: PlayerCount = region === 'teal' ? 4 : region === 'blue' ? 3 : 2;
  return { id, name: { en, ko }, region, minPlayers, slots };
}

// Slot indices are zero-based and stable across eras, cards and board views.
export const CITIES = [
  city('belper', 'Belper', '벨퍼', 'teal', ['cotton', 'manufacturer'], ['coal'], ['pottery']),
  city('derby', 'Derby', '더비', 'teal', ['cotton', 'brewery'], ['cotton', 'manufacturer'], ['iron']),
  city('leek', 'Leek', '리크', 'blue', ['cotton', 'manufacturer'], ['cotton', 'coal']),
  city('stoke-on-trent', 'Stoke-on-Trent', '스토크온트렌트', 'blue', ['cotton', 'manufacturer'], ['pottery', 'iron'], ['manufacturer']),
  city('stone', 'Stone', '스톤', 'blue', ['cotton', 'brewery'], ['manufacturer', 'coal']),
  city('uttoxeter', 'Uttoxeter', '어톡시터', 'blue', ['manufacturer', 'brewery'], ['cotton', 'brewery']),
  city('stafford', 'Stafford', '스태퍼드', 'red', ['manufacturer', 'brewery'], ['pottery']),
  city('burton-on-trent', 'Burton-on-Trent', '버튼온트렌트', 'red', ['manufacturer', 'coal'], ['brewery']),
  city('cannock', 'Cannock', '캐넉', 'red', ['manufacturer', 'coal'], ['coal']),
  city('tamworth', 'Tamworth', '탬워스', 'red', ['cotton', 'coal'], ['cotton', 'coal']),
  city('walsall', 'Walsall', '월솔', 'red', ['iron', 'manufacturer'], ['manufacturer', 'brewery']),
  city('wolverhampton', 'Wolverhampton', '울버햄프턴', 'brown', ['manufacturer'], ['manufacturer', 'coal']),
  city('coalbrookdale', 'Coalbrookdale', '콜브룩데일', 'brown', ['iron', 'brewery'], ['iron'], ['coal']),
  city('dudley', 'Dudley', '더들리', 'brown', ['coal'], ['iron']),
  city('kidderminster', 'Kidderminster', '키더민스터', 'brown', ['cotton', 'coal'], ['cotton']),
  city('worcester', 'Worcester', '우스터', 'brown', ['cotton'], ['cotton']),
  city('birmingham', 'Birmingham', '버밍엄', 'purple', ['cotton', 'manufacturer'], ['manufacturer'], ['iron'], ['manufacturer']),
  city('coventry', 'Coventry', '코번트리', 'purple', ['pottery'], ['manufacturer', 'coal'], ['iron', 'manufacturer']),
  city('nuneaton', 'Nuneaton', '너니턴', 'purple', ['manufacturer', 'brewery'], ['cotton', 'coal']),
  city('redditch', 'Redditch', '레디치', 'purple', ['manufacturer', 'coal'], ['iron']),
];
export type CityId = typeof CITIES[number]['id'];

function farm<T extends string>(id: T, en: string, ko: string) {
  const slots: Industry[][] = [['brewery']];
  return { id, name: { en, ko }, slots };
}
export const FARMS = [
  farm('farm-north', 'Farm Brewery North', '북부 양조장 단지'),
  farm('farm-south', 'Farm Brewery South', '남부 양조장 단지'),
];
export const BUILD_LOCATIONS = [...CITIES, ...FARMS];
export type BuildLocationId = typeof BUILD_LOCATIONS[number]['id'];

export type MerchantBonus =
  | { type: 'vp' | 'money' | 'income'; amount: number }
  | { type: 'develop' };

function merchant<T extends string>(
  id: T, en: string, ko: string, slotCount: number, activePlayers: PlayerCount[],
  bonus: MerchantBonus, connectedCities: CityId[],
) {
  return { id, name: { en, ko }, slotCount, activePlayers, bonus, connectedCities, linkIcons: 2 };
}

export const MERCHANT_LOCATIONS = [
  merchant('shrewsbury', 'Shrewsbury', '슈루즈베리', 1, [2, 3, 4], { type: 'vp', amount: 4 }, ['coalbrookdale']),
  merchant('gloucester', 'Gloucester', '글로스터', 2, [2, 3, 4], { type: 'develop' }, ['redditch', 'worcester']),
  merchant('oxford', 'Oxford', '옥스퍼드', 2, [2, 3, 4], { type: 'income', amount: 2 }, ['birmingham', 'redditch']),
  merchant('warrington', 'Warrington', '워링턴', 2, [3, 4], { type: 'money', amount: 5 }, ['stoke-on-trent']),
  merchant('nottingham', 'Nottingham', '노팅엄', 2, [4], { type: 'vp', amount: 3 }, ['derby']),
];
export type MerchantLocationId = typeof MERCHANT_LOCATIONS[number]['id'];
export type LocationId = BuildLocationId | MerchantLocationId;

function link<A extends LocationId, B extends LocationId>(
  a: A, b: B, era: 'both' | 'rail' | 'canal' = 'both', third?: LocationId,
) {
  const endpoints: LocationId[] = third ? [a, b, third] : [a, b];
  return { id: `${a}-${b}` as const, endpoints, era };
}
export const LINKS = [
  link('belper', 'derby'),
  link('birmingham', 'coventry'),
  link('birmingham', 'dudley'),
  link('birmingham', 'oxford'),
  link('birmingham', 'tamworth'),
  link('birmingham', 'walsall'),
  link('birmingham', 'worcester'),
  link('burton-on-trent', 'derby'),
  link('burton-on-trent', 'stone'),
  link('burton-on-trent', 'tamworth'),
  link('cannock', 'stafford'),
  link('cannock', 'farm-north'),
  link('cannock', 'walsall'),
  link('cannock', 'wolverhampton'),
  link('coalbrookdale', 'kidderminster'),
  link('coalbrookdale', 'shrewsbury'),
  link('coalbrookdale', 'wolverhampton'),
  link('derby', 'nottingham'),
  link('dudley', 'kidderminster'),
  link('dudley', 'wolverhampton'),
  link('gloucester', 'redditch'),
  link('gloucester', 'worcester'),
  link('kidderminster', 'worcester', 'both', 'farm-south'),
  link('leek', 'stoke-on-trent'),
  link('nuneaton', 'tamworth'),
  link('oxford', 'redditch'),
  link('stafford', 'stone'),
  link('stoke-on-trent', 'stone'),
  link('stoke-on-trent', 'warrington'),
  link('walsall', 'wolverhampton'),
  link('burton-on-trent', 'walsall', 'canal'),
  link('belper', 'leek', 'rail'),
  link('birmingham', 'nuneaton', 'rail'),
  link('birmingham', 'redditch', 'rail'),
  link('burton-on-trent', 'cannock', 'rail'),
  link('coventry', 'nuneaton', 'rail'),
  link('derby', 'uttoxeter', 'rail'),
  link('stone', 'uttoxeter', 'rail'),
  link('tamworth', 'walsall', 'rail'),
];
export type LinkId = typeof LINKS[number]['id'];
export const LINK_BY_ID = Object.fromEntries(LINKS.map(l => [l.id, l])) as Record<LinkId, typeof LINKS[number]>;
export const LINK_LIMIT = 14;
