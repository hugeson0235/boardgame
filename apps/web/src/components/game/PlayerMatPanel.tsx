import { useState } from 'react';
import {
  INDUSTRIES, LINK_LIMIT, TILE_DEFINITIONS, resourcesPlaced, type Industry, type TileDefinition,
} from '@boardgame/game-brass-birmingham';
import { Lightbulb } from 'lucide-react';
import { industryName, roman, useLocale, useT } from '../../i18n';
import { useDraftStore } from '../../store/draftStore';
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

export function PlayerMatPanel({ initialPlayerId }: { initialPlayerId: string }) {
  const t = useT();
  const locale = useLocale();
  const { table } = useFlow();
  const { state, currentId } = table;
  const [selectedId, setSelectedId] = useState(initialPlayerId);
  const player = state.players.find((p) => p.id === selectedId) ?? state.players[0]!;
  const developing = useDraftStore((s) => s.kind) === 'develop' && player.id === currentId;
  const { industries, canAdd, toggle } = useDevelopToggle();

  function row(industry: Industry) {
    const mat = player.mat[industry];
    const count = industries.filter((i) => i === industry).length;
    const produces = industry === 'coal' || industry === 'iron' || industry === 'brewery';
    return (
      <section key={industry} className="border-t border-line px-3 py-2.5" data-testid={`mat-row-${industry}`}>
        <h3 className="flex items-center gap-2 font-semibold">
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
        <table className="mt-1 w-full whitespace-nowrap text-[13px]">
          <thead className="text-left text-[11px] text-muted">
            <tr>
              <th className="font-normal">{t('mat.lv')}</th><th className="font-normal">{t('mat.count')}</th><th className="font-normal">{t('wiz.cost')}</th>
              <th className="font-normal">{t(produces ? 'mat.places' : 'res.beer')}</th><th className="font-normal">{t('table.vp')}</th>
              <th className="font-normal">{t('table.income')}</th><th className="font-normal">{t('mat.linkShort')}</th><th />
            </tr>
          </thead>
          <tbody>
            {TILE_DEFINITIONS.filter((d) => d.industry === industry).map((def) => (
              <LevelRow key={def.level} def={def} left={mat.filter((l) => l === def.level).length} isNext={mat[0] === def.level} era={state.era} />
            ))}
          </tbody>
        </table>
      </section>
    );
  }
  return (
    <div data-testid="player-mat-panel">
      <div role="tablist" aria-label={t('tab.mat')} className="flex gap-1.5 overflow-x-auto p-3">
        {state.players.map((p) => (
          <button key={p.id} type="button" role="tab" aria-selected={p.id === player.id} className="btn btn-sm shrink-0 aria-selected:border-accent" data-testid={`mat-tab-${p.id}`} onClick={() => setSelectedId(p.id)}>
            <Medallion color={p.color} name={p.displayName} size={18} />{p.displayName}
          </button>
        ))}
      </div>
      <p className="px-3 pb-2 text-[13px] text-muted">
        {t('table.linksLeft', { n: LINK_LIMIT - state.links.filter((l) => l.ownerId === player.id).length })} · {t('table.cards', { n: player.hand.length })}
      </p>
      {INDUSTRIES.map(row)}
    </div>
  );
}
