import { useState } from 'react';
import {
  BUILD_LOCATIONS, tileDefinition, validateAction, type BrassLegalHints, type BrassState, type Industry, type TileDefinition,
} from '@boardgame/game-brass-birmingham';
import {
  Coins, FlaskConical, Hammer, PoundSterling, Route, Search, SkipForward, type LucideIcon,
} from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import { industryName, locationName, roman, useLocale, useT, type Locale, type StringKey } from '../../i18n';
import { FARM_COLOR, REGION_COLORS, inkOn, playerColor } from '../../lib/colors';
import { EMPTY_DRAFT, resolveDraft, type ActionKind, type BuildTarget } from '../../lib/draft';
import { useDraftStore } from '../../store/draftStore';
import { IndustryCutout } from '../board/IndustryArt';
import { FACE, Socket } from '../board/SocketArt';
import { slotPlace } from '../board/geometry';
import { Barrel, Cube } from '../board/icons';
import { useFlow } from './ActionFlow';
import '../../styles/steam-bottom.css';

const MEDALLION_ICONS: Record<ActionKind, LucideIcon> = {
  build: Hammer, network: Route, develop: FlaskConical, sell: Coins, loan: PoundSterling, scout: Search, pass: SkipForward,
};
const WHY: Partial<Record<ActionKind, StringKey>> = {
  build: 'why.build', network: 'why.network', develop: 'why.develop', sell: 'why.sell', loan: 'why.loan', scout: 'why.scout',
};

/** One brass action seal. A card picked first lights the seals it can pay for, and a held card can be dropped on them. */
export function ActionMedallion({ kind, targeted = false }: { kind: ActionKind; targeted?: boolean }) {
  const t = useT();
  const { table, startAction } = useFlow();
  const Icon = MEDALLION_ICONS[kind];
  const cardId = useDraftStore((s) => (s.kind ? null : s.draggingCardId ?? s.cardId));
  const legal = table.canAct && table.hints.actions.includes(kind);
  const lit = legal && cardId !== null && (kind !== 'build' || table.hints.builds.some((b) => b.cardId === cardId));
  const cardCannotBuild = legal && kind === 'build' && cardId !== null && !lit;
  const why = !legal
    ? t(!table.canAct ? 'why.notTurn' : WHY[kind] ?? 'action.unavailable')
    : cardCannotBuild
      ? t('why.cardCannotBuild')
      : undefined;
  const name = t(`action.${kind}`);
  return (
    <span className="steam-medallion" data-kind={kind} data-lit={lit} title={why}
      data-drop-action={kind === 'build' ? undefined : kind} data-target={targeted}>
      <button type="button" aria-label={name} title={why ? `${name} · ${why}` : name} aria-description={why} disabled={!legal}
        data-testid={`action-${kind}`} onClick={() => startAction(kind)}>
        {kind === 'pass' ? <span className="steam-pass-word">{name}</span> : <Icon aria-hidden />}
      </button>
      <span className="steam-medallion-label" aria-hidden>{name}</span>
    </span>
  );
}

/** True while the industry cards cover the map. */
export const useBuildPicker = () => useDraftStore((s) => s.kind === 'build' && s.build !== null && !s.sourcing);

/** Shared by the industry rail and the full mat, where tiles are developed by pressing them. */
export function useDevelopToggle() {
  const { table } = useFlow();
  const { industries, setIndustries } = useDraftStore(useShallow(({ industries, setIndustries }) => ({ industries, setIndustries })));
  const countOf = (industry: Industry) => industries.filter((i) => i === industry).length;
  const canAdd = (industry: Industry) => table.hints.developments.some((d) =>
    d.industries.length === industries.length + 1 &&
    [...industries, industry].every((x, i) => d.industries[i] === x));
  const setCount = (industry: Industry, count: number) => {
    if (count > countOf(industry)) return setIndustries([...industries, industry]);
    let kept = 0;
    setIndustries(industries.filter((i) => i !== industry || kept++ < count));
  };
  return { countOf, canAdd, setCount };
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

/** Why the selected card (or any card in this hand) cannot build the industry here. */
function whyBlocked(state: BrassState, playerId: string, target: BuildTarget, onlyCardId: string | null = null): Blocked {
  const player = state.players.find((p) => p.id === playerId)!;
  const level = player.mat[target.industry][0];
  if (!level) return 'EMPTY_STACK';
  const def = tileDefinition(target.industry, level);
  if (state.era === 'canal' && !def.canalEraBuildable) return 'RAIL_ONLY';
  if (state.era === 'rail' && !def.railEraBuildable) return 'CANAL_ONLY';
  const cards = onlyCardId ? player.hand.filter((c) => c.id === onlyCardId) : player.hand;
  let furthest: Blocked = 'CARD';
  for (const card of cards) {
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
      <span className="steam-build-coin" title={t('wiz.cost')}>{def.cost}</span>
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

type BuildHint = BrassLegalHints['builds'][number];
/** The least flexible card first, so that a build never spends a Wild card unasked. */
const CARD_PRIORITY = ['location', 'industry', 'wild-industry', 'wild-location'];

/** One industry this city can take, and the slot it would go to. */
interface Offer {
  target: BuildTarget;
  option: BuildHint | null;
  side: 'left' | 'right';
}
/** The slot whose obstacle to show: the pressed one, unless it only defers to a slot printed for this industry alone. */
function blockedSlot(
  state: BrassState, playerId: string, build: BuildTarget, industry: Industry, slots: Industry[][], onlyCardId: string | null,
): number {
  const taking = slots.flatMap((slot, i) => (slot.includes(industry) ? [i] : []));
  const first = taking.includes(build.slotIndex) ? build.slotIndex : taking[0]!;
  const defers = (slotIndex: number) => whyBlocked(state, playerId, { locationId: build.locationId, slotIndex, industry }, onlyCardId) === 'SINGLE_SLOT';
  return defers(first) ? taking.find((i) => !defers(i)) ?? first : first;
}
/**
 * Everything the city takes, once per industry. The pressed slot comes first where it is legal, then any
 * other legal slot, an empty one before a rebuild. With no legal slot, `blockedSlot` says what is missing.
 */
function offersIn(
  state: BrassState, playerId: string, builds: BuildHint[], build: BuildTarget, cardId: string | null, cardLocked: boolean,
): Offer[] {
  const { slots } = BUILD_LOCATIONS.find((l) => l.id === build.locationId)!;
  const hand = state.players.find((p) => p.id === playerId)?.hand ?? [];
  const lockedCard = cardLocked ? cardId : null;
  const rank = (b: BuildHint) => [
    b.slotIndex === build.slotIndex ? 0 : 1,
    b.overbuild ? 1 : 0,
    b.slotIndex,
    b.cardId === cardId ? -1 : CARD_PRIORITY.indexOf(hand.find((c) => c.id === b.cardId)?.type ?? ''),
  ];
  const before = (a: number[], b: number[]) => a.map((x, i) => x - b[i]!).find((d) => d !== 0) ?? 0;
  const here = builds
    .filter((b) => b.locationId === build.locationId && (!lockedCard || b.cardId === lockedCard))
    .sort((a, b) => before(rank(a), rank(b)));
  const offers = [...new Set(slots.flat())].map((industry): Offer => {
    const option = here.find((b) => b.industry === industry) ?? null;
    const slotIndex = option?.slotIndex ?? blockedSlot(state, playerId, build, industry, slots, lockedCard);
    // A slot's cards stand on its own side of the city. The middle one of three leans left.
    const onRight = slots.length === 4 ? slotIndex % 2 === 1 : slotIndex > (slots.length - 1) / 2;
    return { target: { locationId: build.locationId, slotIndex, industry }, option, side: onRight ? 'right' : 'left' };
  });
  // Neither side may tower over the other: a card whose industry the other half takes as well is moved first.
  for (;;) {
    const left = offers.filter((o) => o.side === 'left');
    const right = offers.filter((o) => o.side === 'right');
    if (Math.abs(left.length - right.length) < 2) return offers;
    const [crowded, side] = left.length > right.length ? [left, 'right' as const] : [right, 'left' as const];
    const shared = crowded.find((o) => slots.some((slot, i) => i !== o.target.slotIndex && slot.includes(o.target.industry)));
    (shared ?? crowded.at(-1)!).side = side;
  }
}

function BuildCard({ offer, row, rows, locale, lockedCard, onPoint }: {
  offer: Offer; row: number; rows: number; locale: Locale; lockedCard: string | null; onPoint(slotIndex: number | null): void;
}) {
  const t = useT();
  const { table, busy, perform } = useFlow();
  const { setBuild, startSourcing, setHoveredCard } = useDraftStore(
    useShallow(({ setBuild, startSourcing, setHoveredCard }) => ({ setBuild, startSourcing, setHoveredCard })),
  );
  const { state } = table;
  const { target, option, side } = offer;
  const { industry } = target;
  const player = state.players.find((p) => p.id === table.currentId)!;
  const level = player.mat[industry][0];
  const def = level ? tileDefinition(industry, level) : null;
  const reason = option ? null : BLOCKED[whyBlocked(state, player.id, target, lockedCard)][locale === 'ko' ? 0 : 1];
  /** Builds at once, unless equally near mines or works leave the player something to choose. */
  const choose = () => {
    if (!option || busy) return;
    setBuild(target, option.cardId, lockedCard !== null);
    const { action } = resolveDraft(state, player.id, { ...EMPTY_DRAFT, kind: 'build', build: target, cardId: option.cardId });
    if (action) void perform(action);
    else startSourcing();
  };
  // The hand lifts the card this building would spend, and the city shows where it would stand.
  const point = () => {
    setHoveredCard(option?.cardId ?? null);
    onPoint(target.slotIndex);
  };
  const leave = () => {
    setHoveredCard(null);
    onPoint(null);
  };
  return (
    <li className="steam-build-card" data-state={reason ? 'blocked' : 'legal'} data-testid={`build-card-${industry}`}
      data-slot={target.slotIndex} data-side={side} style={{ gridRow: rows > 0 ? `${row} / span ${rows}` : row }}
      onPointerEnter={point} onPointerLeave={leave} onFocus={point} onBlur={leave}>
      <h3>{industryName(industry, locale)}</h3>
      <div className="steam-build-body">
        {def ? <TileCosts def={def} /> : <span className="steam-build-side" />}
        <span className="steam-build-tile">
          <span className="steam-build-art" style={{ backgroundColor: playerColor(player.color), color: inkOn(player.color) }} onClick={choose}>
            <svg viewBox="0 0 100 100" className="size-full" aria-hidden>
              <ellipse cx="50" cy="78" rx="42" ry="15" fill="#000" opacity="0.3" />
              <IndustryCutout industry={industry} x={2} y={2} size={96} />
            </svg>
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
      {option
        ? (
          <button type="button" className="steam-pill" disabled={busy} data-testid={`build-industry-${industry}`} onClick={choose}>
            {t(option.overbuild ? 'wiz.overbuild' : 'action.build')}
          </button>
        )
        : <p className="steam-build-blocked" data-testid={`build-blocked-${industry}`}>{reason}</p>}
    </li>
  );
}

/** Every industry of the city, laid over the dimmed map on either side of it. One press on a card's pill builds it. */
export function BuildPicker() {
  const t = useT();
  const locale = useLocale();
  const { table } = useFlow();
  const picking = useBuildPicker();
  const build = useDraftStore((s) => s.build);
  const cardId = useDraftStore((s) => s.cardId);
  const cardLocked = useDraftStore((s) => s.cardLocked);
  const reset = useDraftStore((s) => s.reset);
  const [pointed, setPointed] = useState<number | null>(null);
  if (!picking || !build || !table.canAct || !table.currentId || table.state.pendingDecision || table.state.gameOver) return null;
  const place = BUILD_LOCATIONS.find((l) => l.id === build.locationId)!;
  const { slots } = place;
  const lockedCard = cardLocked ? cardId : null;
  const offers = offersIn(table.state, table.currentId, table.hints.builds, build, cardId, cardLocked);
  const columns = (['left', 'right'] as const).map((side) => offers.filter((o) => o.side === side));
  const rows = Math.max(...columns.map((c) => c.length));
  return (
    <div className="steam-iron steam-picker" data-testid="action-wizard" data-kind="build" data-view="picker"
      onClick={(event) => { if (event.target === event.currentTarget) reset(); }}>
      <ul className="steam-build-grid" data-count={offers.length} data-rows={rows} aria-label={t('wiz.industry')}>
        {columns.flatMap((column) => column.map((offer, i) => (
          // A card alone on its side stands level with the city.
          <BuildCard key={offer.target.industry} offer={offer} row={i + 1} rows={column.length < rows ? rows : 0} locale={locale} lockedCard={lockedCard} onPoint={setPointed} />
        )))}
        <li className="steam-picker-city" style={{ gridRow: `1 / span ${rows}` }}>
          <span className="steam-picker-sockets" data-slots={slots.length} aria-hidden>
            {/* The same sockets in the same places as on the map, so the city is recognized at once. */}
            {slots.map((slot, i) => {
              const { row, column, centered } = slotPlace(build.locationId, i, slots.length);
              return (
                <span key={i} className="steam-picker-socket" data-slot={i} data-current={i === build.slotIndex} data-pointed={i === pointed}
                  data-centered={centered} style={{ gridRow: row + 1, gridColumn: centered ? '1 / -1' : column + 1 }}>
                  <svg viewBox={`0 0 ${FACE} ${FACE}`} className="size-full"><Socket industries={slot} /></svg>
                </span>
              );
            })}
          </span>
          <h2 className="steam-picker-name" style={{ backgroundColor: 'region' in place ? REGION_COLORS[place.region] : FARM_COLOR }}>{locationName(build.locationId, locale)}</h2>
        </li>
      </ul>
    </div>
  );
}
