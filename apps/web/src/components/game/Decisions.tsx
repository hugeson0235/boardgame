import { INDUSTRIES, tileDefinition } from '@boardgame/game-brass-birmingham';
import type { ReactNode } from 'react';
import { locationName, tileName, useLocale, useT } from '../../i18n';
import { IndustryIcon } from '../board/icons';
import { useFlow } from './ActionFlow';

/** Floats beside the board instead of covering it, since both decisions depend on what is there. */
function DecisionPanel({ title, testId, children }: { title: string; testId: string; children: ReactNode }) {
  const { error } = useFlow();
  return (
    <div className="absolute inset-x-0 top-3 z-20 flex justify-center px-3">
      <section role="dialog" aria-label={title} data-testid={testId} className="enter max-h-[70%] w-full max-w-md overflow-y-auto rounded-md border border-brass bg-raised p-4 shadow-lg">
        <h2 className="display mb-1 text-lg">{title}</h2>
        {children}
        {error && <p role="alert" className="mt-2 text-danger-text">{error}</p>}
      </section>
    </div>
  );
}

export function GloucesterDevelopModal() {
  const t = useT();
  const locale = useLocale();
  const { table, perform, busy } = useFlow();
  if (!table.canAct || table.state.pendingDecision?.type !== 'gloucester-develop') return null;
  const player = table.state.players.find((p) => p.id === table.currentId)!;
  return (
    <DecisionPanel title={t('glo.title')} testId="gloucester-modal">
      <p className="mb-3 text-muted">{t('glo.body')}</p>
      <div className="grid grid-cols-2 gap-1.5">
        {INDUSTRIES.map((industry) => {
          const level = player.mat[industry][0];
          const legal = table.hints.developableIndustries.includes(industry);
          return (
            <button key={industry} type="button" className="btn !justify-start" disabled={!legal || busy} title={legal || !level ? undefined : t('mat.locked')} data-testid={`gloucester-${industry}`} onClick={() => void perform({ type: 'gloucester_develop', industry })}>
              <IndustryIcon industry={industry} size={18} />{level ? tileName(industry, level, locale) : t('mat.none')}
            </button>
          );
        })}
      </div>
      {table.hints.canSkipDevelop && (
        <button type="button" className="btn mt-2 w-full" disabled={busy} data-testid="gloucester-skip" onClick={() => void perform({ type: 'gloucester_develop', industry: null })}>{t('glo.skip')}</button>
      )}
    </DecisionPanel>
  );
}

export function ShortfallModal() {
  const t = useT();
  const locale = useLocale();
  const { table, perform, busy } = useFlow();
  const { state, hints, currentId, canAct } = table;
  const pending = state.pendingDecision;
  if (!canAct || pending?.type !== 'shortfall') return null;
  const player = state.players.find((p) => p.id === currentId)!;
  return (
    <DecisionPanel title={t('short.title')} testId="shortfall-modal">
      <p className="mb-3">{t('short.body', { owed: pending.amountOwed, cash: player.money })}</p>
      <ul className="space-y-1.5">
        {state.boardTiles.filter((tile) => hints.shortfallTileIds.includes(tile.id)).map((tile) => (
          <li key={tile.id}>
            <button type="button" className="btn w-full !justify-between" disabled={busy} data-testid={`demolish-${tile.id}`} onClick={() => void perform({ type: 'sell_shortfall_tile', tileId: tile.id })}>
              <span>{locationName(tile.locationId, locale)} · {tileName(tile.industry, tile.level, locale)}</span>
              <span className="text-danger-text">{t('short.demolish', { n: Math.floor(tileDefinition(tile.industry, tile.level).cost / 2) })}</span>
            </button>
          </li>
        ))}
      </ul>
    </DecisionPanel>
  );
}
