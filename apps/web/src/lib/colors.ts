import { PLAYER_COLORS, type PlayerColor, type Region } from '@boardgame/game-brass-birmingham';

export const COLOR_IDS = Object.keys(PLAYER_COLORS) as PlayerColor[];
export const playerColor = (color: string): string => PLAYER_COLORS[color as PlayerColor] ?? '#8a949e';
/** Ink that stays readable on the given player color. */
export const inkOn = (color: string): string => (color === 'white' || color === 'yellow' ? '#1b1e22' : '#ffffff');

/** The pigment of each region, on the map's ribbons and on its cards alike. Only the players' own colors are bright. */
export const REGION_COLORS: Record<Region, string> = {
  teal: '#1f4a47', blue: '#264261', red: '#6b2822', brown: '#553a23', purple: '#47305b',
};
/** The two breweries in the country belong to no region. */
export const FARM_COLOR = '#3b3a26';
