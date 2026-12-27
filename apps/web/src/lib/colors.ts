import { PLAYER_COLORS, type PlayerColor } from '@boardgame/game-brass-birmingham';

export const COLOR_IDS = Object.keys(PLAYER_COLORS) as PlayerColor[];
export const playerColor = (color: string): string => PLAYER_COLORS[color as PlayerColor] ?? '#8a949e';
/** Ink that stays readable on the given player color. */
export const inkOn = (color: string): string => (color === 'white' || color === 'yellow' ? '#1b1e22' : '#ffffff');
