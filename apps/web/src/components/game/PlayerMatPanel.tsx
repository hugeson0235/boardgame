import { useId, useState } from 'react';
import {
  INDUSTRIES, LINK_LIMIT, TILE_DEFINITIONS, resourcesPlaced, type Era, type Industry, type TileDefinition,
} from '@boardgame/game-brass-birmingham';
import { Lightbulb } from 'lucide-react';
import { industryName, roman, tileName, useLocale, useT, type StringKey } from '../../i18n';
import { playerColor } from '../../lib/colors';
import { useDraftStore } from '../../store/draftStore';
import { useUiStore, type MatView } from '../../store/uiStore';
import { Barrel, Cube, IndustryIcon } from '../board/icons';
import { Medallion } from '../ui/PlayerChip';
import { useDevelopToggle } from './ActionWizard';
import { useFlow } from './ActionFlow';
import { RulebookTooltip } from './RulebookTooltip';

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

function Repeat({ kind, count }: { kind: 'coal' | 'iron' | 'beer'; count: number }) {
  return (
    <span className="inline-flex items-center gap-px">
      {Array.from({ length: count }, (_, i) => (kind === 'beer' ? <Barrel key={i} size={10} /> : <Cube key={i} kind={kind} size={11} />))}
    </span>
  );
}

/** Era-locked stacks show the yield of their only legal era, including Brewery IV. */
function tileYield(def: TileDefinition, era: Era) {
  return resourcesPlaced(def, !def.canalEraBuildable ? 'rail' : !def.railEraBuildable ? 'canal' : era);
}

function LevelRow({ def, left, isNext, era }: { def: TileDefinition; left: number; isNext: boolean; era: Era }) {
  const t = useT();
  const only = !def.railEraBuildable ? 'mat.canalOnly' : !def.canalEraBuildable ? 'mat.railOnly' : null;
  const produced = tileYield(def, era);
  return (
    <tr className={left === 0 ? 'opacity-45' : isNext ? 'font-semibold' : ''} data-testid={`mat-${def.industry}-${def.level}`} data-left={left}>
      <td className="display whitespace-nowrap py-1 pr-1">
        <span className={isNext ? 'text-accent-text' : ''}>{roman(def.level)}</span>
        {!def.developable && <span role="img" aria-label={t('mat.locked')} title={t('mat.locked')}><Lightbulb size={13} className="ml-0.5 inline text-accent-text" /></span>}
      </td>
      <td className="pr-1">{left}/{def.quantity}</td>
      <td className="pr-1">
        <span className="inline-flex items-center gap-1">£{def.cost}<Repeat kind="coal" count={def.coal} /><Repeat kind="iron" count={def.iron} /></span>
      </td>
      <td className="pr-1">{def.beerToFlip > 0 ? <Repeat kind="beer" count={def.beerToFlip} /> : def.industry === 'coal' || def.industry === 'iron' || def.industry === 'brewery' ? `+${produced}` : '0'}</td>
      <td className="pr-1">{def.vp}</td>
      <td className="pr-1">+{def.incomeAdvance}</td>
      <td>{def.linkIcons}</td>
      <td className="whitespace-nowrap text-right text-[11px] font-normal text-muted">{only && t(only)}</td>
    </tr>
  );
}

const VIEWS: { view: MatView; label: StringKey }[] = [
  { view: 'physical', label: 'mat.viewPhysical' },
  { view: 'table', label: 'mat.viewTable' },
];

/** The drawer and the full mat describe the same physical counters. */
export function useTileDetails(def: TileDefinition, left: number, isNext: boolean, era: Era) {
  const t = useT();
  const locale = useLocale();
  const only = !def.railEraBuildable ? 'mat.canalOnly' : !def.canalEraBuildable ? 'mat.railOnly' : null;
  const produced = tileYield(def, era);
  const costCubes = [...Array<'coal'>(def.coal).fill('coal'), ...Array<'iron'>(def.iron).fill('iron')];
  const mineral = def.industry === 'coal' || def.industry === 'iron' ? def.industry : null;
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
  return { only, produced, costCubes, mineral, facts, edges } as const;
}

/** One level of an industry as it lies on the physical mat: cost, stacked counters, then rewards. */
function TileStack({ def, left, isNext, era, color }: {
  def: TileDefinition; left: number; isNext: boolean; era: Era; color: string;
}) {
  const t = useT();
  const { only, produced, costCubes, mineral, facts, edges } = useTileDetails(def, left, isNext, era);
  return (
    <li
      className="grid grid-cols-[1.45rem_2.2rem_1.25rem] justify-center gap-x-[2px] py-1"
      data-testid={`mat-${def.industry}-${def.level}`} data-left={left} title={facts} aria-label={facts}
    >
      <span className={`flex flex-col items-end gap-0.5 text-[11.5px] font-semibold leading-none ${left ? '' : 'opacity-55'}`}>
        <span className="pt-0.5">£{def.cost}</span>
        {costCubes.length > 0 && <span className="flex flex-col items-end gap-px">{costCubes.map((kind, i) => <Cube key={i} kind={kind} size={12} />)}</span>}
      </span>
      {left ? (
        <span
          className="relative h-[2.6rem] rounded-[4px] border border-[#0b0d10] p-[2px]"
          style={{
            background: `linear-gradient(150deg, rgb(255 255 255 / 0.28), transparent 45%), ${playerColor(color)}`,
            marginBottom: left * 3,
            boxShadow: [...(isNext ? ['0 0 0 2px var(--glow)', '0 0 10px 2px var(--glow)'] : []), ...edges].join(', '),
          }}
        >
          <span className="block size-full overflow-hidden rounded-[2px] bg-[#2c3339]"><IndustryArt industry={def.industry} /></span>
          <span className="display absolute top-0 left-0 rounded-br-[4px] rounded-tl-[3px] bg-[#14171c] px-1 text-[10.5px] leading-[0.95rem] text-[#f6efdf]">{roman(def.level)}</span>
          {!def.developable && (
            <span role="img" aria-label={t('mat.locked')} className="absolute -top-1 -right-1 rounded-full border border-[#5e4012] bg-[#ffdf8a] p-[2px] text-[#5e3c00] shadow-[0_0_7px_#ffc94d]"><Lightbulb size={11} strokeWidth={2.6} /></span>
          )}
          {left > 1 && <span className="absolute -right-1 -bottom-1 rounded-full border border-[#d8b46a] bg-[#14171c] px-1 text-[10.5px] font-bold leading-[0.9rem] text-[#f6efdf]">×{left}</span>}
        </span>
      ) : (
        <span className="flex h-[2.6rem] items-center justify-center rounded-[4px] border border-dashed border-line text-muted shadow-[inset_0_2px_5px_var(--shadow)]">
          <span className="display text-[13px]">{roman(def.level)}</span>
        </span>
      )}
      <span className={`flex flex-col items-start gap-[3px] text-[11px] font-semibold leading-none ${left ? '' : 'opacity-55'}`}>
        <svg viewBox="0 0 20 18" width="19" height="17" aria-hidden>
          <path d="M5.3 1h9.4L19 9l-4.3 8H5.3L1 9z" fill="#f6efdf" stroke="#a87b2c" strokeWidth="1.4" />
          <text x="10" y="13" fontSize="11" fontWeight="700" textAnchor="middle" fill="#1b1e22">{def.vp}</text>
        </svg>
        <span className="whitespace-nowrap">+{def.incomeAdvance}<span aria-hidden className="text-accent-text">↑</span></span>
        {def.linkIcons > 0 && (
          <span className="flex gap-0.5 pl-px">{Array.from({ length: def.linkIcons }, (_, i) => <span key={i} className="size-[7px] rounded-full border border-[#d8b46a] bg-[#2f6f96]" />)}</span>
        )}
      </span>
      <span className="col-span-3 flex h-[14px] items-center justify-center gap-1 text-[11px] leading-none">
        {only && (
          <span className="whitespace-nowrap rounded-full border border-brass px-1 text-[10px] leading-[0.8rem] text-accent-text">
            {t(def.railEraBuildable ? 'board.railLink' : 'board.canalLink')}
          </span>
        )}
        {def.beerToFlip > 0 && <Repeat kind="beer" count={def.beerToFlip} />}
        {produced > 0 && <>+{produced}{mineral ? <Cube kind={mineral} size={11} /> : <Barrel size={9} />}</>}
      </span>
    </li>
  );
}

export function PlayerMatPanel({ initialPlayerId }: { initialPlayerId: string }) {
  const t = useT();
  const locale = useLocale();
  const { table } = useFlow();
  const { state, currentId } = table;
  const [selectedId, setSelectedId] = useState(initialPlayerId);
  const player = state.players.find((p) => p.id === selectedId) ?? state.players[0]!;
  const developing = useDraftStore((s) => s.kind) === 'develop' && player.id === currentId;
  const { industries, canAdd, toggle } = useDevelopToggle();
  const { matView, setMatView } = useUiStore();

  function row(industry: Industry) {
    const mat = player.mat[industry];
    const count = industries.filter((i) => i === industry).length;
    const produces = industry === 'coal' || industry === 'iron' || industry === 'brewery';
    const levels = TILE_DEFINITIONS.filter((d) => d.industry === industry).map((def) => ({
      def, left: mat.filter((l) => l === def.level).length, isNext: mat[0] === def.level,
    }));
    return (
      <section key={industry} className={matView === 'physical' ? 'plaque mx-1.5 mb-2 px-1 py-1.5' : 'border-t border-line px-3 py-2.5'} data-testid={`mat-row-${industry}`}>
        <h3 className="flex items-center gap-2 px-1 font-semibold">
          <IndustryIcon industry={industry} size={18} className="text-brass" />
          <span className="flex-1">{industryName(industry, locale)}</span>
          {industry === 'pottery' && <><RulebookTooltip rule="rule.lightbulb" /><RulebookTooltip rule="rule.pottery1" /></>}
          {developing ? (
            <button type="button" className="btn btn-sm" aria-pressed={count > 0} disabled={!count && !canAdd(industry)} data-testid={`mat-develop-${industry}`} onClick={() => toggle(industry)}>
              {t('action.develop')}{count > 1 && ` ×${count}`}
            </button>
          ) : (
            <span className="text-[13px] font-normal text-muted">{mat.length ? t('mat.left', { n: mat.length }) : t('mat.none')}</span>
          )}
        </h3>
        {matView === 'physical' ? (
          <ol className="mt-1 grid grid-cols-4">
            {levels.map(({ def, left, isNext }) => (
              <TileStack key={def.level} def={def} left={left} isNext={isNext} era={state.era} color={player.color} />
            ))}
          </ol>
        ) : <table className="mt-1 w-full whitespace-nowrap text-[13px]">
          <thead className="text-left text-[11px] text-muted">
            <tr>
              <th className="font-normal">{t('mat.lv')}</th><th className="font-normal">{t('mat.count')}</th><th className="font-normal">{t('wiz.cost')}</th>
              <th className="font-normal">{t(produces ? 'mat.places' : 'res.beer')}</th><th className="font-normal">{t('table.vp')}</th>
              <th className="font-normal">{t('table.income')}</th><th className="font-normal">{t('mat.linkShort')}</th><th />
            </tr>
          </thead>
          <tbody>
            {levels.map(({ def, left, isNext }) => <LevelRow key={def.level} def={def} left={left} isNext={isNext} era={state.era} />)}
          </tbody>
        </table>}
      </section>
    );
  }
  return (
    <div data-testid="player-mat-panel">
      <div role="tablist" aria-label={t('tab.mat')} className="grid grid-cols-2 gap-1.5 p-2">
        {state.players.map((p) => (
          <button key={p.id} type="button" role="tab" aria-selected={p.id === player.id} title={p.displayName} className="btn btn-sm min-w-0 !px-1 aria-selected:!border-accent aria-selected:text-accent-text" data-testid={`mat-tab-${p.id}`} onClick={() => setSelectedId(p.id)}>
            <Medallion color={p.color} name={p.displayName} characterId={p.characterId} size={22} /><span className="truncate">{p.displayName}</span>
          </button>
        ))}
      </div>
      <div className="flex items-center justify-between gap-2 px-3 pb-2">
        <p className="text-[13px] text-muted">
          {t('table.linksLeft', { n: LINK_LIMIT - state.links.filter((l) => l.ownerId === player.id).length })} · {t('table.cards', { n: player.hand.length })}
        </p>
        <div role="radiogroup" aria-label={t('mat.view')} className="flex shrink-0">
          {VIEWS.map(({ view, label }, i) => (
            <button key={view} type="button" role="radio" aria-checked={matView === view} className={`btn btn-sm whitespace-nowrap ${i ? 'rounded-l-none' : 'rounded-r-none'}`} data-testid={`mat-view-${view}`} onClick={() => setMatView(view)}>
              {t(label)}
            </button>
          ))}
        </div>
      </div>
      {INDUSTRIES.map(row)}
    </div>
  );
}
