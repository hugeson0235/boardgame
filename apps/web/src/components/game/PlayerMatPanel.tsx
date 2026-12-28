import { useState, type CSSProperties } from 'react';
import {
  INDUSTRIES, LINK_LIMIT, TILE_DEFINITIONS, resourcesPlaced, type Industry, type TileDefinition,
} from '@boardgame/game-brass-birmingham';
import { Lightbulb } from 'lucide-react';
import { industryName, roman, tileName, useLocale, useT, type StringKey } from '../../i18n';
import { inkOn, playerColor } from '../../lib/colors';
import { useDraftStore } from '../../store/draftStore';
import { useUiStore, type MatView } from '../../store/uiStore';
import { Barrel, Cube, IndustryIcon } from '../board/icons';
import { Medallion } from '../ui/PlayerChip';
import { useDevelopToggle } from './ActionWizard';
import { useFlow } from './ActionFlow';
import { RulebookTooltip } from './RulebookTooltip';

function Repeat({ kind, count }: { kind: 'coal' | 'iron' | 'beer'; count: number }) {
  return (
    <span className="inline-flex items-center gap-px">
      {Array.from({ length: count }, (_, i) => (kind === 'beer' ? <Barrel key={i} size={10} /> : <Cube key={i} kind={kind} size={11} />))}
    </span>
  );
}

function LevelRow({ def, left, isNext, era }: { def: TileDefinition; left: number; isNext: boolean; era: 'canal' | 'rail' }) {
  const t = useT();
  const only = !def.railEraBuildable ? 'mat.canalOnly' : !def.canalEraBuildable ? 'mat.railOnly' : null;
  const produced = resourcesPlaced(def, era);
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

/** One level of an industry as it lies on the physical mat: cost, stacked counters, then rewards. */
function TileStack({ def, left, isNext, era, color }: {
  def: TileDefinition; left: number; isNext: boolean; era: 'canal' | 'rail'; color: string;
}) {
  const t = useT();
  const locale = useLocale();
  const only = !def.railEraBuildable ? 'mat.canalOnly' : !def.canalEraBuildable ? 'mat.railOnly' : null;
  const produced = resourcesPlaced(def, era);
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
  // Every counter under the top one shows as another cut edge.
  const edges = Array.from({ length: Math.max(1, left) }, (_, i) => `0 ${(i + 1) * 3}px 0 ${i % 2 ? '#7c6a4d' : '#2a2118'}`);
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
          className="relative flex h-[2.6rem] flex-col items-center justify-end rounded-[4px] border border-[#0b0d10] pb-[3px]"
          style={{
            background: `linear-gradient(150deg, rgb(255 255 255 / 0.28), transparent 45%), ${playerColor(color)}`, color: inkOn(color),
            marginBottom: Math.max(1, left) * 3,
            boxShadow: [...(isNext ? ['0 0 0 2px var(--glow)', '0 0 10px 2px var(--glow)'] : []), ...edges].join(', '),
          } satisfies CSSProperties}
        >
          <span className="display absolute top-0 left-0 rounded-br-[4px] rounded-tl-[3px] bg-[#14171c] px-1 text-[10.5px] leading-[0.95rem] text-[#f6efdf]">{roman(def.level)}</span>
          {!def.developable && (
            <span role="img" aria-label={t('mat.locked')} className="absolute -top-1 -right-1 rounded-full border border-[#5e4012] bg-[#ffdf8a] p-[2px] text-[#5e3c00] shadow-[0_0_7px_#ffc94d]"><Lightbulb size={11} strokeWidth={2.6} /></span>
          )}
          <IndustryIcon industry={def.industry} size={22} />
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
