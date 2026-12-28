import type { ReactNode } from 'react';
import {
  INDUSTRIES, cardName, incomeLevel, type Card, type Industry, type ResourceChoice,
} from '@boardgame/game-brass-birmingham';
import { Check, X } from 'lucide-react';
import { industryName, linkName, locationName, tileName, useLocale, useT } from '../../i18n';
import { useDraftStore } from '../../store/draftStore';
import { IndustryIcon } from '../board/icons';
import { useFlow } from './ActionFlow';
import { RulebookTooltip } from './RulebookTooltip';
import { describeSource } from './sources';

const signed = (n: number) => (n > 0 ? `+${n}` : String(n));

function Section({ title, tip, children }: { title: string; tip?: ReactNode; children: ReactNode }) {
  return (
    <section className="flex min-w-0 flex-wrap items-center gap-1.5">
      <h3 className="flex items-center gap-2 font-medium text-muted">{title}{tip}</h3>
      {children}
    </section>
  );
}

function BuildStep() {
  const t = useT();
  const locale = useLocale();
  const { table, buildsHere } = useFlow();
  const { build, cardId, setBuild } = useDraftStore();
  if (!build) {
    const builds = table.hints.builds.filter((b) => !cardId || b.cardId === cardId);
    const places = new Set(builds.map((b) => `${b.locationId}:${b.slotIndex}`)).size;
    return (
      <p className="flex items-start gap-2">
        <span>{t('wiz.buildWhere')} <span className="text-muted">{t('wiz.optionsCount', { n: places })}</span></span>
        <RulebookTooltip rule="rule.single" />
      </p>
    );
  }
  const options = [...new Map(buildsHere.map((b) => [b.industry, b])).values()];
  return (
    <Section title={locationName(build.locationId, locale)} tip={<RulebookTooltip rule="rule.minerals" />}>
      <div className="flex flex-wrap gap-1.5" role="group" aria-label={t('wiz.industry')}>
        {options.map((option) => (
          <button
            key={option.industry}
            type="button"
            className="btn btn-sm"
            aria-pressed={option.industry === build.industry}
            data-testid={`build-industry-${option.industry}`}
            onClick={() => {
              const card = buildsHere.find((b) => b.industry === option.industry && b.cardId === cardId) ?? option;
              setBuild({ ...build, industry: option.industry }, card.cardId);
            }}
          >
            <IndustryIcon industry={option.industry} size={20} />
            <span>{tileName(option.industry, option.level, locale)}</span>
            {option.overbuild && <span className="text-[13px] font-normal text-danger-text">{t('wiz.overbuild')}</span>}
          </button>
        ))}
      </div>
    </Section>
  );
}

function NetworkStep() {
  const t = useT();
  const locale = useLocale();
  const { table } = useFlow();
  const { linkIds, setLinks } = useDraftStore();
  const [first] = linkIds;
  const canDouble = linkIds.length === 1 && table.hints.networks.some((n) => n.linkIds.length === 2 && n.linkIds[0] === first);
  if (!first) {
    return <p className="flex items-start gap-2">{t('wiz.networkWhere')}<RulebookTooltip rule="rule.farm" /></p>;
  }
  return (
    <Section title={t('wiz.links')} tip={table.state.era === 'rail' && <RulebookTooltip rule="rule.double" />}>
      <ol className="flex flex-wrap gap-1">
        {linkIds.map((id, i) => (
          <li key={id} className="flex items-center gap-1 rounded border border-line pl-2">
            <span>{linkName(id, locale)}</span>
            <button type="button" className="btn btn-quiet btn-sm btn-icon" aria-label={`${t('ui.remove')}: ${linkName(id, locale)}`} onClick={() => setLinks(linkIds.filter((_, x) => x !== i))}><X size={15} /></button>
          </li>
        ))}
      </ol>
      {canDouble && <p className="text-xs text-muted">{t('wiz.networkSecond')}</p>}
    </Section>
  );
}

/** Shared by the wizard and the player mat, where clicking a row does the same thing. */
export function useDevelopToggle() {
  const { table } = useFlow();
  const { industries, toggleIndustry } = useDraftStore();
  const canAdd = (industry: Industry) => table.hints.developments.some((d) =>
    d.industries.length === industries.length + 1 &&
    [...industries, industry].every((x, i) => d.industries[i] === x));
  return { industries, canAdd, toggle: (industry: Industry) => toggleIndustry(industry, canAdd(industry)) };
}

function DevelopStep() {
  const t = useT();
  const locale = useLocale();
  const { table } = useFlow();
  const { industries, canAdd, toggle } = useDevelopToggle();
  const player = table.state.players.find((p) => p.id === table.currentId)!;
  return (
    <>
      <p className="flex items-start gap-2">{t('wiz.developPick')}<RulebookTooltip rule="rule.lightbulb" /></p>
      <div className="flex flex-wrap gap-1.5">
        {INDUSTRIES.map((industry) => {
          const count = industries.filter((i) => i === industry).length;
          const level = player.mat[industry][0];
          const locked = industry === 'pottery' && (level === 1 || level === 3);
          return (
            <span key={industry} title={locked ? t('mat.locked') : undefined}>
              <button
                type="button"
                className="btn btn-sm"
                aria-pressed={count > 0}
                disabled={!count && !canAdd(industry)}
                data-testid={`develop-${industry}`}
                onClick={() => toggle(industry)}
              >
                <IndustryIcon industry={industry} size={18} />
                <span className="flex-1 text-left">{level ? tileName(industry, level, locale) : industryName(industry, locale)}</span>
                {count > 1 && <span>×{count}</span>}
              </button>
            </span>
          );
        })}
      </div>
    </>
  );
}

function SellStep() {
  const t = useT();
  const locale = useLocale();
  const { table, saleOptions } = useFlow();
  const { sales, addSale, removeSale, sellTileId } = useDraftStore();
  const { state } = table;
  const nameTile = (id: string) => {
    const tile = state.boardTiles.find((x) => x.id === id);
    return tile ? `${locationName(tile.locationId, locale)} ${tileName(tile.industry, tile.level, locale)}` : id;
  };
  const nameMerchant = (id: string) => locationName(id.split(':')[0]!, locale);
  const shown = sellTileId ? saleOptions.filter((o) => o.tileId === sellTileId) : saleOptions;
  return (
    <>
      <p>{t('wiz.sellPick')}</p>
      {sales.length > 0 && (
        <ol className="flex flex-wrap gap-1" data-testid="sale-chain">
          {sales.map((sale, i) => (
            <li key={sale.tileId} className="flex items-center gap-1 rounded border border-line pl-2">
              <span>{i + 1}. {t('wiz.sellTo', { tile: nameTile(sale.tileId), merchant: nameMerchant(sale.merchantId) })}</span>
              <button type="button" className="btn btn-quiet btn-sm btn-icon" aria-label={`${t('ui.remove')}: ${nameTile(sale.tileId)}`} onClick={() => removeSale(sale.tileId)}><X size={15} /></button>
            </li>
          ))}
        </ol>
      )}
      {shown.length > 0 && (
        <Section title={t(sales.length ? 'wiz.sellMore' : 'action.sell')}>
          <div className="flex flex-wrap gap-1.5">
            {shown.map((option) => {
              const merchant = state.merchants.find((m) => m.id === option.merchantId)!;
              return (
                <button key={`${option.tileId}|${option.merchantId}`} type="button" className="btn btn-sm flex-wrap text-left" data-testid={`sell-${option.tileId}-${option.merchantId}`} onClick={() => addSale({ tileId: option.tileId, merchantId: option.merchantId })}>
                  <span>{t('wiz.sellTo', { tile: nameTile(option.tileId), merchant: nameMerchant(option.merchantId) })}</span>
                  <span className="shrink-0 text-[13px] font-normal text-muted">
                    {merchant.type === 'any' ? t('board.anyGoods') : industryName(merchant.type as Industry, locale)} · {t('board.beer', { n: option.beerToFlip })}
                  </span>
                </button>
              );
            })}
          </div>
        </Section>
      )}
    </>
  );
}

/** Repeats of the same source are merged: "Coal ×2, Market £3". */
function useSourceSummary(choices: ResourceChoice[]) {
  const t = useT();
  const locale = useLocale();
  const { table } = useFlow();
  const groups = new Map<string, { label: string; count: number; cost: number }>();
  for (const choice of choices) {
    const key = `${choice.resource}|${choice.selected}`;
    const group = groups.get(key) ?? {
      label: `${t(`res.${choice.resource}`)}: ${describeSource(table.state, choice, choice.selected, table.currentId!, locale, t).title}`,
      count: 0, cost: 0,
    };
    group.count++;
    group.cost += choice.cost;
    groups.set(key, group);
  }
  return [...groups.entries()];
}

function Preview() {
  const t = useT();
  const { table, resolution } = useFlow();
  const { preview } = resolution;
  const sources = useSourceSummary(preview?.resourceChoices ?? []);
  if (!preview) return null;
  const player = table.state.players.find((p) => p.id === table.currentId)!;
  // Only what changes, so the bar stays one line above the hand.
  const rows: [string, string, string][] = [];
  if (preview.cost) rows.push([t('wiz.cost'), `£${preview.cost}`, 'preview-cost']);
  rows.push([t('wiz.cash'), `£${player.money} → £${player.money + preview.moneyDelta}`, 'preview-cash']);
  if (preview.incomeSpaceDelta) rows.push([t('table.incomeLevel'), `${incomeLevel(player.incomeSpace)} → ${preview.incomeLevelAfter} (${signed(preview.incomeSpaceDelta)})`, 'preview-income']);
  if (preview.vpDelta) rows.push([t('table.vp'), signed(preview.vpDelta), 'preview-vp']);
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
      <dl className="flex flex-wrap gap-1.5 tabular-nums" aria-label={t('wiz.preview')} data-testid="action-preview">
        {rows.map(([label, value, id]) => (
          <div key={id} className="delta-pill flex gap-1.5 whitespace-nowrap">
            <dt className="text-muted">{label}</dt><dd className="font-semibold" data-testid={id}>{value}</dd>
          </div>
        ))}
      </dl>
      {sources.length > 0 && (
        <ul className="flex flex-wrap gap-x-3 text-xs" aria-label={t('wiz.sources')}>
          {sources.map(([key, { label, count, cost }]) => (
            <li key={key}>{label}{count > 1 && ` ×${count}`} <span className="text-accent-text">{cost ? `£${cost}` : t('res.free')}</span></li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function ActionWizard() {
  const t = useT();
  const locale = useLocale();
  const { table, resolution, error, busy, perform } = useFlow();
  const draft = useDraftStore();
  const { state, canAct, currentId } = table;
  const current = state.players.find((p) => p.id === currentId);
  const card: Card | undefined = current?.hand.find((c) => c.id === draft.cardId);
  const { kind } = draft;
  if (state.gameOver || !canAct || !current || state.pendingDecision || (!kind && !card)) return null;

  const { action, hasTarget, preview } = resolution;
  const reset = (
    <button type="button" className="btn btn-quiet btn-sm shrink-0" data-testid="action-reset" aria-label={t('wiz.reset')} title={t('wiz.reset')} onClick={draft.reset}>
      <X size={15} aria-hidden /><span className="command-reset-label">{t('wiz.reset')}</span>
    </button>
  );
  const chosen = card && <span className="chosen-card" data-testid="wizard-card">{cardName(card)[locale]}</span>;
  if (!kind) {
    return (
      <div className="hud-glass command-bar enter mx-auto flex w-fit items-center gap-2 rounded-2xl" data-testid="action-wizard">
        {chosen}
        <p>{locale === 'ko' ? '보드에서 건설할 칸을 고르거나 아래 행동을 선택하세요.' : 'Choose a build slot on the board or an action below.'}</p>
        {reset}
      </div>
    );
  }

  const confirm = (
    <button type="button" className="brass-seal brass-gold command-confirm" disabled={!action || busy}
      data-testid="action-confirm" onClick={() => { if (action) void perform(action); }}>
      <Check size={17} aria-hidden />{t('wiz.confirm', { action: t(`action.${kind}`) })}
    </button>
  );
  const showPreview = preview && kind !== 'pass' && kind !== 'scout';
  return (
    <div className="hud-glass command-bar enter mx-auto rounded-xl" data-testid="action-wizard" data-kind={kind}>
      <div className="command-row">
        <h2 className="display text-base text-accent-text">{t(`action.${kind}`)}</h2>
        {kind === 'scout'
          ? <span className="chosen-card">{t('wiz.scoutCount', { n: draft.scoutIds.length })}</span>
          : chosen ?? (kind !== 'build' && <span className="text-muted">{t('wiz.needCard')}</span>)}
        <div className="command-step">
          {kind === 'build' && <BuildStep />}
          {kind === 'network' && <NetworkStep />}
          {kind === 'develop' && <DevelopStep />}
          {kind === 'sell' && <SellStep />}
          {((kind === 'loan' && !preview) || kind === 'pass' || kind === 'scout') && <p>{t(`wiz.${kind}`)}</p>}
        </div>
        {showPreview && <Preview />}
        <div className="command-actions">
          {reset}
          {confirm}
        </div>
      </div>
      {hasTarget && !preview && <p className="text-danger-text">{t('wiz.illegal')}</p>}
      {error && <p role="alert" className="text-danger-text" data-testid="action-error">{error}</p>}
    </div>
  );
}
