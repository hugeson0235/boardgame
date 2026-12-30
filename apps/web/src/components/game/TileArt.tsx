import { useId } from 'react';
import { resourcesPlaced, type Era, type Industry, type TileDefinition } from '@boardgame/game-brass-birmingham';
import { tileName, useLocale, useT } from '../../i18n';

/** Three oak casks on flagstones. Keep the paint servers local to each miniature. */
function BreweryArt() {
  const id = useId();
  return (
    <svg className="size-full" viewBox="0 0 120 120" aria-hidden>
      <defs>
        <linearGradient id={`${id}-oak`}>
          <stop stopColor="#462417" /><stop offset=".16" stopColor="#bc7139" /><stop offset=".32" stopColor="#e1a856" />
          <stop offset=".54" stopColor="#a55727" /><stop offset=".8" stopColor="#582919" /><stop offset="1" stopColor="#281918" />
        </linearGradient>
        <linearGradient id={`${id}-steel`}>
          <stop stopColor="#373b3d" /><stop offset=".22" stopColor="#e3d9b8" /><stop offset=".43" stopColor="#939998" />
          <stop offset=".7" stopColor="#383e42" /><stop offset=".88" stopColor="#171c20" /><stop offset="1" stopColor="#7c7771" />
        </linearGradient>
        <g id={`${id}-cask`}>
          <ellipse cx="28" cy="52" rx="27" ry="9" fill="#0d1115" opacity=".75" />
          <path d="M4 9Q-2 32 4 51C9 62 39 62 44 51Q50 32 44 9Z" fill={`url(#${id}-oak)`} stroke="#201715" strokeWidth="2" />
          <g fill="none" stroke="#422219" strokeWidth="1.1">
            <path d="M9 14Q4 31 9 55M16 17Q13 34 16 58M24 17V58M32 16Q36 34 32 57M39 14Q44 35 39 55" />
            <path d="M12 28L11 38M19 34V47M22 26V37M28 33L29 48M36 28L37 41" opacity=".5" />
          </g>
          <g fill={`url(#${id}-steel)`} stroke="#211919" strokeWidth="1.2">
            <path d="M4 10C9 20 39 20 44 10L45 15C39 25 9 25 3 15Z" />
            <path d="M2 21C8 31 40 31 46 21L47 26C40 36 8 36 1 26Z" />
            <path d="M1 39C8 49 40 49 47 39L46 44C40 54 8 54 2 44Z" />
            <path d="M3 49C11 58 37 58 45 49L44 53C38 62 10 62 4 53Z" />
          </g>
          <ellipse cx="24" cy="10" rx="20.5" ry="8.5" fill="#8e4b26" stroke="#271713" strokeWidth="1.8" />
          <ellipse cx="24" cy="10" rx="17.5" ry="6.5" fill="#d69449" stroke="#ffcf7e" strokeWidth="1.2" />
          <path d="M9 13L24 4M17 16L34 5M28 16L40 9" stroke="#7e4729" fill="none" />
          <ellipse cx="30" cy="11" rx="3" ry="1.9" fill="#351e13" stroke="#f6bd68" />
          <path d="M12 29h2M12 47h2M35 29h2M35 47h2" stroke="#f9deaa" strokeWidth="1.6" />
        </g>
      </defs>
      <path fill="#2c3339" d="M0 0H120V120H0Z" />
      <path fill="#464846" d="M0 81L55 53L120 84L70 119Z" />
      <path d="M17 91L71 62M36 101L91 73M56 112L112 80M20 73L87 109M41 63L107 95" stroke="#1e2528" strokeWidth="2" />
      <use href={`#${id}-cask`} x="36" y="12" />
      <use href={`#${id}-cask`} x="9" y="35" />
      <use href={`#${id}-cask`} x="55" y="47" />
    </svg>
  );
}

/** A riveted jib, suspended ladle and casting bed lit by the pour. */
function IronWorksArt() {
  const id = useId();
  return (
    <svg className="size-full" viewBox="0 0 120 120" aria-hidden>
      <defs>
        <radialGradient id={`${id}-heat`}>
          <stop stopColor="#ffce58" /><stop offset=".4" stopColor="#ff6511" stopOpacity=".85" />
          <stop offset="1" stopColor="#bd3013" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={`${id}-iron`}>
          <stop stopColor="#1d2227" /><stop offset=".24" stopColor="#716c62" /><stop offset=".55" stopColor="#352827" />
          <stop offset=".82" stopColor="#b34117" /><stop offset="1" stopColor="#ffb12c" />
        </linearGradient>
      </defs>
      <path fill="#2c3339" d="M0 0H120V120H0Z" />
      <path fill="#171a1f" d="M2 79L65 51L119 82L60 116Z" />
      <path fill="#5b5043" d="M4 75L64 48L116 78L59 110Z" />
      <circle cx="76" cy="77" r="59" fill={`url(#${id}-heat)`} />
      <g stroke="#18191b" strokeWidth="2" strokeLinejoin="round">
        <path fill="#474849" d="M9 76L31 66L47 76V85L25 94L9 85Z" />
        <path fill="#8c806a" d="M9 76L31 66L47 76L25 85Z" />
        <path fill={`url(#${id}-iron)`} d="M17 28H32L36 78L26 83L15 77Z" />
        <path fill="#c98142" d="M31 61L29 52L60 18L68 19Z" />
        <path fill="#393c3d" d="M10 32L63 7L78 13V23L25 48L10 41Z" />
        <path fill="#a9916f" d="M10 32L63 7L78 13L25 38Z" />
        <path fill="#865438" d="M25 38L78 13V23L25 48Z" />
        <path d="M70 23V37L47 56M70 37L82 50" fill="none" strokeWidth="3.5" />
        <circle cx="70" cy="20" r="5" fill="#d8994a" />
        <path fill="#3c302b" d="M47 91L85 70L108 82V91L70 111L47 100Z" />
        <path fill="#dd6630" d="M47 91L85 70L108 82L70 103Z" />
      </g>
      <path stroke="#f0bb78" strokeWidth="2.4" strokeDasharray="2 6" d="M30 41L65 24M20 46V73" />
      <path fill="#ffde48" stroke="#a23b10" strokeWidth="2" d="M55 91L85 75L100 82L70 98Z" />
      <g transform="rotate(18 62 61)" stroke="#211919" strokeWidth="2">
        <path fill={`url(#${id}-iron)`} d="M41 51L47 78Q62 87 77 78L83 51Z" />
        <ellipse cx="62" cy="51" rx="21" ry="8.5" fill="#ff7e12" />
        <ellipse cx="63" cy="53" rx="17" ry="5" fill="#fff39a" stroke="none" />
        <path fill="none" strokeWidth="4" d="M44 62Q62 71 80 62" />
        <circle cx="58" cy="66" r="5" fill="#aa7f54" />
      </g>
      <path d="M74 57Q87 57 80 78L81 85" fill="none" stroke="#ff7c0a" strokeWidth="10" />
      <path d="M71 56Q85 57 79 78L80 85L73 89M89 85L79 85" stroke="#fff7a6" strokeWidth="4" fill="none" />
      <path d="M90 66L94 61M99 72L103 70M91 78L95 76M70 85L66 82M86 51L89 43M95 48L98 45" stroke="#ffd260" strokeWidth="2" />
    </svg>
  );
}

export function IndustryArt({ industry }: { industry: Industry }) {
  if (industry === 'iron') return <IronWorksArt />;
  if (industry === 'brewery') return <BreweryArt />;
  return <img src={`/assets/industries/${industry}.webp`} alt="" draggable={false} className="size-full object-cover" />;
}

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
