import { useEffect, type ReactNode } from 'react';
import {
  BUILD_LOCATIONS, INDUSTRIES, cardName, incomeLevel, tileDefinition, validateAction,
  type BrassState, type Card, type Industry, type ResourceChoice, type TileDefinition,
} from '@boardgame/game-brass-birmingham';
import {
  Coins, FlaskConical, Hammer, PoundSterling, Route, Search, SkipForward, X, type LucideIcon,
} from 'lucide-react';
import { create } from 'zustand';
import {
  industryName, linkName, locationName, roman, tileName, useLocale, useT, type Locale, type StringKey,
} from '../../i18n';
import { inkOn, playerColor } from '../../lib/colors';
import { ACTION_KINDS, type ActionKind, type BuildTarget } from '../../lib/draft';
import { useDraftStore } from '../../store/draftStore';
import { IndustryThumb } from '../board/IndustryArt';
import { Barrel, Cube, IndustryIcon } from '../board/icons';
import { useFlow } from './ActionFlow';
import { RulebookTooltip } from './RulebookTooltip';
import { describeSource } from './sources';
import '../../styles/steam-bottom.css';

const signed = (n: number) => (n > 0 ? `+${n}` : String(n));

const MEDALLION_ICONS: Record<ActionKind, LucideIcon> = {
  build: Hammer, network: Route, develop: FlaskConical, sell: Coins, loan: PoundSterling, scout: Search, pass: SkipForward,
};
const WHY: Partial<Record<ActionKind, StringKey>> = {
  build: 'why.build', network: 'why.network', develop: 'why.develop', sell: 'why.sell', loan: 'why.loan', scout: 'why.scout',
};

/** One brass action seal. The arc in the corner and the bar for a chosen card both offer them. */
export function ActionMedallion({ kind }: { kind: ActionKind }) {
  const t = useT();
  const { table, startAction } = useFlow();
  const Icon = MEDALLION_ICONS[kind];
  const legal = table.canAct && table.hints.actions.includes(kind);
  const why = legal ? undefined : t(!table.canAct ? 'why.notTurn' : WHY[kind] ?? 'action.unavailable');
  const name = t(`action.${kind}`);
  return (
    <span className="steam-medallion" data-kind={kind} title={why}>
      <button type="button" aria-label={name} aria-description={why} disabled={!legal}
        data-testid={`action-${kind}`} onClick={() => startAction(kind)}>
        {kind === 'pass' ? <span className="steam-pass-word">{name}</span> : <Icon aria-hidden />}
      </button>
      <span className="steam-medallion-label" aria-hidden>{name}</span>
    </span>
  );
}

const siteOf = (build: BuildTarget) => `${build.locationId}:${build.slotIndex}:${build.industry}`;
/**
 * The building whose resource sources are being picked. Sources are chosen on the map, so the
 * industry overlay steps aside for them, but only once the player has settled on that industry.
 */
const useSourcing = create<{ site: string | null }>()(() => ({ site: null }));

/** True while the industry cards cover the map. */
export function useBuildPicker(): boolean {
  const { resolution } = useFlow();
  const build = useDraftStore((s) => (s.kind === 'build' ? s.build : null));
  const site = useSourcing((s) => s.site);
  return build !== null && !(resolution.unresolved && site === siteOf(build));
}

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
  const { table } = useFlow();
  const { build, cardId } = useDraftStore();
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
  return (
    <Section title={locationName(build.locationId, locale)} tip={<RulebookTooltip rule="rule.minerals" />}>
      <button type="button" className="btn btn-sm" onClick={() => useSourcing.setState({ site: null })}>
        <IndustryIcon industry={build.industry} size={18} />
        {locale === 'ko' ? '산업 다시 선택' : 'Change industry'}
      </button>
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
          <li key={id} className="steam-chip">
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
      <div className="flex flex-wrap justify-center gap-1.5">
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
                <IndustryThumb industry={industry} size={22} className="rounded-[3px]" />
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
            <li key={sale.tileId} className="steam-chip">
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
    <div className="flex min-w-0 flex-wrap items-center justify-center gap-x-3 gap-y-1">
      <dl className="flex flex-wrap justify-center gap-1.5 tabular-nums" aria-label={t('wiz.preview')} data-testid="action-preview">
        {rows.map(([label, value, id]) => (
          <div key={id} className="steam-delta">
            <dt>{label}</dt><dd data-testid={id}>{value}</dd>
          </div>
        ))}
      </dl>
      {sources.length > 0 && (
        <ul className="flex flex-wrap justify-center gap-x-3 text-xs" aria-label={t('wiz.sources')}>
          {sources.map(([key, { label, count, cost }]) => (
            <li key={key}>{label}{count > 1 && ` ×${count}`} <span className="text-accent-text">{cost ? `£${cost}` : t('res.free')}</span></li>
          ))}
        </ul>
      )}
    </div>
  );
}

const BLOCKED = {
  FUNDS: ['자금 부족', 'Not enough money'],
  NO_SOURCE: ['석탄 부족', 'Not enough coal'],
  EMPTY_STACK: ['타일 소진', 'No tiles left'],
  RAIL_ONLY: ['철도 시대 전용', 'Rail Era only'],
  CANAL_ONLY: ['운하 시대 전용', 'Canal Era only'],
  CARD: ['맞는 카드 없음', 'No matching card'],
  NETWORK: ['내 네트워크 밖', 'Outside your network'],
  OVERBUILD_LEVEL: ['재건설 불가', 'Cannot overbuild'],
  OVERBUILD_OWNER: ['상대 타일', "Opponent's tile"],
  SINGLE_SLOT: ['전용 칸 우선', 'Use the single slot first'],
  CANAL_LIMIT: ['도시당 타일 1개', 'One tile per city'],
} satisfies Record<string, [string, string]>;
type Blocked = keyof typeof BLOCKED;
/** The order in which the engine checks a build. A card that gets further shows the more useful obstacle. */
const CHECKS: Blocked[] = ['CARD', 'NETWORK', 'OVERBUILD_LEVEL', 'OVERBUILD_OWNER', 'SINGLE_SLOT', 'CANAL_LIMIT', 'NO_SOURCE', 'FUNDS'];

/** Why no card in this hand can build the industry here. */
function whyBlocked(state: BrassState, playerId: string, target: BuildTarget): Blocked {
  const player = state.players.find((p) => p.id === playerId)!;
  const level = player.mat[target.industry][0];
  if (!level) return 'EMPTY_STACK';
  const def = tileDefinition(target.industry, level);
  if (state.era === 'canal' && !def.canalEraBuildable) return 'RAIL_ONLY';
  if (state.era === 'rail' && !def.railEraBuildable) return 'CANAL_ONLY';
  let furthest: Blocked = 'CARD';
  for (const card of player.hand) {
    const result = validateAction(state, playerId, { type: 'build', cardId: card.id, ...target });
    if (result.ok) continue;
    // Only a tie between sources stops the engine earlier, and there the money is what runs out.
    const code = result.code === 'CHOOSE_SOURCE' ? 'FUNDS' : result.code;
    const reason = CHECKS.find((check) => check === code);
    if (reason && CHECKS.indexOf(reason) > CHECKS.indexOf(furthest)) furthest = reason;
  }
  return furthest;
}

/** What the tile costs on its left, and what it earns on its right, as on the printed player mat. */
function TileCosts({ def }: { def: TileDefinition }) {
  const t = useT();
  return (
    <span className="steam-build-side">
      <span className="steam-coin" title={t('wiz.cost')}>£{def.cost}</span>
      {Array.from({ length: def.coal }, (_, i) => <span key={`coal${i}`} title={t('res.coal')}><Cube kind="coal" size={26} /></span>)}
      {Array.from({ length: def.iron }, (_, i) => <span key={`iron${i}`} title={t('res.iron')}><Cube kind="iron" size={26} /></span>)}
    </span>
  );
}
function TileGains({ def }: { def: TileDefinition }) {
  const t = useT();
  return (
    <span className="steam-build-side">
      <span title={t('table.vp')}>
        <svg viewBox="0 0 30 32" width="30" height="32" aria-hidden>
          <path d="M15 1.5 28 9v14l-13 7.5L2 23V9z" fill="#1d3266" stroke="#d9b264" strokeWidth="2" strokeLinejoin="round" />
          <path d="M15 5 25 10.8v10.4L15 27 5 21.2V10.8z" fill="none" stroke="#6f8fd0" strokeWidth="0.8" />
          <text x="15" y="21" textAnchor="middle" fontSize="14" fontWeight="700" fill="#f4f7ff">{def.vp}</text>
        </svg>
      </span>
      <span title={t('table.income')}>
        <svg viewBox="0 0 32 32" width="32" height="32" aria-hidden>
          <path d="M16 1.5 30.5 16H24v12.5H8V16H1.5z" fill="#fff6dc" stroke="#b9842f" strokeWidth="1.8" strokeLinejoin="round" />
          <path d="M8 25.5q8 4 16 0V29q-8 3.5-16 0z" fill="#e6b84f" stroke="#8a5d1a" strokeWidth="0.9" />
          <text x="16" y="22" textAnchor="middle" fontSize="14" fontWeight="700" fill="#22180a">{def.incomeAdvance}</text>
        </svg>
      </span>
      {def.linkIcons > 0 && (
        <span className="flex" title={t('mat.links')}>
          {Array.from({ length: def.linkIcons }, (_, i) => (
            <svg key={i} viewBox="0 0 16 17" width="16" height="17" aria-hidden>
              <path d="M8 1 15 5v7l-7 4-7-4V5z" fill="#1d3266" stroke="#d9b264" strokeWidth="1.2" />
              <path d="M4.5 8.5h7" stroke="#dce7ff" strokeWidth="1.3" /><circle cx="4.5" cy="8.5" r="1.7" fill="#dce7ff" /><circle cx="11.5" cy="8.5" r="1.7" fill="#dce7ff" />
            </svg>
          ))}
        </span>
      )}
    </span>
  );
}

function BuildCard({ build, industry, locale }: { build: BuildTarget; industry: Industry; locale: Locale }) {
  const t = useT();
  const { table, buildsHere, resolution } = useFlow();
  const { cardId, setBuild } = useDraftStore();
  const player = table.state.players.find((p) => p.id === table.currentId)!;
  const level = player.mat[industry][0];
  const def = level ? tileDefinition(industry, level) : null;
  const options = buildsHere.filter((b) => b.industry === industry);
  const option = options.find((b) => b.cardId === cardId) ?? options[0];
  const selected = build.industry === industry;
  const pickSources = selected && resolution.unresolved !== null;
  const target = { ...build, industry };
  const reason = option ? null : BLOCKED[whyBlocked(table.state, player.id, target)][locale === 'ko' ? 0 : 1];
  const choose = () => {
    if (!option) return;
    setBuild(target, option.cardId);
    useSourcing.setState({ site: siteOf(target) });
  };
  return (
    <li className="steam-build-card" data-state={reason ? 'blocked' : selected ? 'selected' : 'legal'} data-testid={`build-card-${industry}`}>
      <h3>{industryName(industry, locale)}</h3>
      <div className="steam-build-body">
        {def ? <TileCosts def={def} /> : <span className="steam-build-side" />}
        <span className="steam-build-tile">
          <span className="steam-build-art" style={{ backgroundColor: playerColor(player.color), color: inkOn(player.color) }} onClick={choose}>
            <IndustryThumb industry={industry} className="size-full" />
            {def && def.beerToFlip > 0 && (
              <span className="steam-build-beer" title={t('board.beer', { n: def.beerToFlip })}>
                {Array.from({ length: def.beerToFlip }, (_, i) => <Barrel key={i} size={13} />)}
              </span>
            )}
          </span>
          <span className="steam-build-level">{level ? roman(level) : '–'}</span>
        </span>
        {def ? <TileGains def={def} /> : <span className="steam-build-side" />}
      </div>
      {reason
        ? <p className="steam-build-blocked" data-testid={`build-blocked-${industry}`}>{reason}</p>
        : (
          <button type="button" className="steam-pill" aria-pressed={selected} data-testid={`build-industry-${industry}`} onClick={choose}>
            {selected && !pickSources ? (locale === 'ko' ? '선택됨' : 'Selected') : t('action.build')}
            {option!.overbuild && <small>{t('wiz.overbuild')}</small>}
          </button>
        )}
    </li>
  );
}

/** The city's industry cards, laid over the dimmed map. */
function BuildPicker({ build, chosen, error }: { build: BuildTarget; chosen: ReactNode; error: string | null }) {
  const t = useT();
  const locale = useLocale();
  const { resolution } = useFlow();
  const reset = useDraftStore((s) => s.reset);
  const { slots } = BUILD_LOCATIONS.find((l) => l.id === build.locationId)!;
  const industries = slots[build.slotIndex]!;
  return (
    <div className="steam-iron steam-picker" data-testid="action-wizard" data-kind="build" data-view="picker"
      onClick={(event) => { if (event.target === event.currentTarget) reset(); }}>
      <div className="steam-picker-stage">
        <ul className="steam-build-grid" data-count={industries.length} role="group" aria-label={t('wiz.industry')}>
          {industries.map((industry) => <BuildCard key={industry} build={build} industry={industry} locale={locale} />)}
          <li className="steam-picker-city">
            <span className="flex gap-1" aria-hidden>
              {slots.map((slot, i) => (
                <span key={i} className="steam-picker-socket" data-current={i === build.slotIndex}>
                  {slot.map((industry) => <IndustryThumb key={industry} industry={industry} className="min-w-0 flex-1" />)}
                </span>
              ))}
            </span>
            <h2 className="steam-picker-name">{locationName(build.locationId, locale)}</h2>
          </li>
        </ul>
        <div className="steam-plaque steam-picker-preview">
          {chosen}
          <RulebookTooltip rule="rule.minerals" />
          {resolution.preview ? <Preview /> : <p className="text-danger-text">{t('wiz.illegal')}</p>}
          {error && <p role="alert" className="basis-full text-center text-danger-text" data-testid="action-error">{error}</p>}
        </div>
      </div>
    </div>
  );
}

/**
 * The step at hand and what it will change. Confirming and cancelling happen in the execution arch
 * of the hand bar, which is on screen whenever this is.
 */
export function ActionWizard() {
  const t = useT();
  const locale = useLocale();
  const { table, resolution, error } = useFlow();
  const draft = useDraftStore();
  const picking = useBuildPicker();
  const { state, canAct, currentId } = table;
  const current = state.players.find((p) => p.id === currentId);
  const card: Card | undefined = current?.hand.find((c) => c.id === draft.cardId);
  const { kind, build } = draft;
  useEffect(() => () => useSourcing.setState({ site: null }), []);
  if (state.gameOver || !canAct || !current || state.pendingDecision || (!kind && !card)) return null;

  const { hasTarget, preview } = resolution;
  const chosen = card && <span className="steam-card-chip" data-testid="wizard-card">{cardName(card)[locale]}</span>;
  if (!kind) {
    return (
      <div className="steam-iron steam-plaque steam-command command-bar" data-testid="action-wizard">
        <div className="steam-command-row">
          {chosen}
          <p>{locale === 'ko' ? '보드에서 건설할 칸을 고르거나 행동을 선택하세요.' : 'Choose a build slot on the board, or an action.'}</p>
          <div className="steam-command-actions" role="group" aria-label={t('tab.action')}>
            {ACTION_KINDS.map((option) => <ActionMedallion key={option} kind={option} />)}
          </div>
        </div>
      </div>
    );
  }
  if (build && picking) return <BuildPicker build={build} chosen={chosen} error={error} />;

  const showPreview = preview && kind !== 'pass' && kind !== 'scout';
  return (
    <div className="steam-iron steam-plaque steam-command command-bar" data-testid="action-wizard" data-kind={kind}>
      <div className="steam-command-row">
        <h2 className="steam-command-title">{t(`action.${kind}`)}</h2>
        {kind === 'scout'
          ? <span className="steam-card-chip">{t('wiz.scoutCount', { n: draft.scoutIds.length })}</span>
          : chosen ?? (kind !== 'build' && <span className="text-muted">{t('wiz.needCard')}</span>)}
        <div className="steam-command-step">
          {kind === 'build' && <BuildStep />}
          {kind === 'network' && <NetworkStep />}
          {kind === 'develop' && <DevelopStep />}
          {kind === 'sell' && <SellStep />}
          {((kind === 'loan' && !preview) || kind === 'pass' || kind === 'scout') && <p>{t(`wiz.${kind}`)}</p>}
        </div>
        {showPreview && <Preview />}
      </div>
      {hasTarget && !preview && <p className="text-center text-danger-text">{t('wiz.illegal')}</p>}
      {error && <p role="alert" className="text-center text-danger-text" data-testid="action-error">{error}</p>}
    </div>
  );
}
