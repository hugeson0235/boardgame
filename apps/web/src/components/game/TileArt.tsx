import { resourcesPlaced, type Era, type TileDefinition } from '@boardgame/game-brass-birmingham';
import { tileName, useLocale, useT } from '../../i18n';

/** Era-locked stacks show the yield of their only legal era, including Brewery IV. */
function tileYield(def: TileDefinition, era: Era) {
  return resourcesPlaced(def, !def.canalEraBuildable ? 'rail' : !def.railEraBuildable ? 'canal' : era);
}

/** The industry rail and the full mat describe the same physical counters. */
export function useTileDetails(def: TileDefinition, left: number, isNext: boolean, era: Era) {
  const t = useT();
  const locale = useLocale();
  const only = !def.railEraBuildable ? 'mat.canalOnly' : !def.canalEraBuildable ? 'mat.railOnly' : null;
  const produced = tileYield(def, era);
  const facts = [
    tileName(def.industry, def.level, locale), t('mat.left', { n: left }),
    `${t('wiz.cost')} £${def.cost}`,
    def.coal && `${t('res.coal')} ${def.coal}`, def.iron && `${t('res.iron')} ${def.iron}`,
    def.beerToFlip && `${t('res.beer')} ${def.beerToFlip}`, produced && `${t('mat.places')} ${produced}`,
    `${t('table.vp')} ${def.vp}`, `${t('table.income')} +${def.incomeAdvance}`, `${t('mat.links')} ${def.linkIcons}`,
    only && t(only), !def.developable && t('mat.locked'), isNext && t('mat.nextTile'),
  ].filter(Boolean).join(' · ');
  const edges = Array.from({ length: left }, (_, i) =>
    `0 ${i * 3 + 1}px 0 #b2986c, 0 ${i * 3 + 3}px 0 #31261b`);
  return { produced, facts, edges };
}
