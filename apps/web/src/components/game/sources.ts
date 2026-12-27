import {
  MERCHANT_LOCATIONS, type BrassState, type ResourceChoice,
} from '@boardgame/game-brass-birmingham';
import { locationName, tileName, type Locale, type Translate } from '../../i18n';

export interface SourceInfo {
  id: string;
  title: string;
  detail: string;
}

/** Where a cube or barrel comes from, whose it is, what is left and what else happens. */
export function describeSource(
  state: BrassState, choice: ResourceChoice, id: string, playerId: string, locale: Locale, t: Translate,
): SourceInfo {
  const price = choice.cost ? `£${choice.cost}` : t('res.free');
  const tile = state.boardTiles.find((x) => x.id === id);
  if (tile) {
    const owner = state.players.find((p) => p.id === tile.ownerId)!;
    return {
      id,
      title: `${locationName(tile.locationId, locale)} · ${tileName(tile.industry, tile.level, locale)}`,
      detail: [
        owner.id === playerId ? t('res.own') : owner.displayName,
        t('res.left', { n: tile.resources }),
        price,
        ...(tile.resources === 1 ? [t('res.flips')] : []),
      ].join(' · '),
    };
  }
  const merchant = state.merchants.find((m) => m.id === id);
  if (merchant) {
    const { bonus } = MERCHANT_LOCATIONS.find((m) => m.id === merchant.locationId)!;
    const reward = bonus.type === 'develop' ? t('board.developBonus')
      : bonus.type === 'income' ? t('board.incomeBonus', { n: bonus.amount })
      : bonus.type === 'vp' ? t('board.vpBonus', { n: bonus.amount }) : `+£${bonus.amount}`;
    return {
      id,
      title: `${locationName(merchant.locationId, locale)} · ${t('res.merchantBeer')}`,
      detail: `${price} · ${t('board.bonus')} ${reward}`,
    };
  }
  return { id, title: t('res.market'), detail: price };
}
