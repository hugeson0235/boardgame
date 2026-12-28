import {
  COAL_MARKET, IRON_MARKET, LINK_BY_ID, coalSources, getCurrentPlayerIds, incomeLevel, tileDefinition,
  type BoardTile, type BrassState,
} from '@boardgame/game-brass-birmingham';
import type { Locale } from '../i18n';
import type { BannerEvent, FxEvent, FxPointRef } from './fxTypes';

const slot = ({ locationId, slotIndex }: BoardTile): FxPointRef => ({ kind: 'slot', locationId, slotIndex });
const anchor = (name: string): FxPointRef => ({ kind: 'anchor', name });
const signed = (value: number) => value > 0 ? `+${value}` : String(value);

/** Local keys are checkpoint:step, online keys are match:seq:undone. */
export function isForwardStep(before: string, after: string): boolean {
  if (after.endsWith(':true')) return false;
  const position = /^(.*:)?(\d+)(?::(?:true|false))?$/;
  const a = position.exec(before);
  const b = position.exec(after);
  return !!a && !!b && a[1] === b[1] && Number(b[2]) === Number(a[2]) + 1;
}

export function transitionBanner(before: BrassState, after: BrassState, locale: Locale): BannerEvent | null {
  const ko = locale === 'ko';
  const base = { id: 'banner', kind: 'banner' } as const;
  if (after.gameOver) {
    return before.gameOver ? null : { ...base, variant: 'gameover', title: ko ? '게임 종료' : 'Game Over' };
  }
  if (before.era === 'canal' && after.era === 'rail') {
    return { ...base, variant: 'era', title: ko ? '철도 시대 개막' : 'Rail Era Begins', subtitle: '1830 – 1870' };
  }
  if (before.round !== after.round) {
    const canal = after.era === 'canal';
    const era = ko ? (canal ? '운하 시대' : '철도 시대') : (canal ? 'Canal Era' : 'Rail Era');
    const round = ko ? `${after.round}라운드` : `Round ${after.round}`;
    return { ...base, variant: 'round', title: `${era} · ${round}` };
  }
  const next = getCurrentPlayerIds(after)[0];
  if (!next || getCurrentPlayerIds(before)[0] === next) return null;
  const name = after.players.find((p) => p.id === next)!.displayName;
  return { ...base, variant: 'turn', title: ko ? `${name}의 차례` : `${name}'s Turn` };
}

type Resource = Extract<FxEvent, { kind: 'resource-fly' }>['resource'];

/** Derive only public effects. In a redacted match all hidden cards have the same placeholder ID. */
export function diffStateToFx(before: BrassState, after: BrassState, locale: Locale): FxEvent[] {
  const events: FxEvent[] = [];
  const id = () => String(events.length);
  const ko = locale === 'ko';
  const actorId = getCurrentPlayerIds(before)[0];
  const actor = anchor(`player-${actorId}`);
  const bank = anchor('bank');
  const vpText = (value: number) => `${signed(value)} ${ko ? '승점' : 'VP'}`;
  const oldTiles = new Map(before.boardTiles.map((tile) => [tile.id, tile]));
  const built: BoardTile[] = [];
  const supplies: Record<Resource, FxPointRef[]> = { coal: [], iron: [], beer: [] };
  const sales: FxPointRef[] = [];

  for (const tile of after.boardTiles) {
    const old = oldTiles.get(tile.id);
    const { locationId, slotIndex, industry } = tile;
    const at = slot(tile);
    // An overbuild reuses the old slot ID. Its remaining cubes were removed, never consumed.
    const placed = !old || old.level !== tile.level || old.ownerId !== tile.ownerId || old.industry !== industry;
    if (placed) {
      built.push(tile);
      const color = after.players.find((p) => p.id === tile.ownerId)!.color;
      events.push({ id: id(), kind: 'tile-impact', slotId: tile.id, locationId, slotIndex, industry, color });
    } else if (industry === 'brewery' || industry === 'coal' || industry === 'iron') {
      const resource = industry === 'brewery' ? 'beer' : industry;
      for (let i = tile.resources; i < old.resources; i++) supplies[resource].push(at);
    }

    // A new mine or iron works can immediately sell its full stock to market.
    if (tile.flipped && (placed || !old.flipped)) {
      const { vp, incomeAdvance, beerToFlip } = tileDefinition(industry, tile.level);
      events.push({ id: id(), kind: 'tile-flip-burst', slotId: tile.id, locationId, slotIndex, vp, incomeAdvance });
      events.push({ id: id(), kind: 'float-text', at, text: vpText(vp), tone: 'vp' });
      if (incomeAdvance > 0) {
        events.push({ id: id(), kind: 'float-text', at, text: `+${incomeAdvance}↑`, tone: 'income' });
      }
      for (let i = 0; i < beerToFlip; i++) sales.push(at);
    }
  }

  const links = after.links.filter((link) => !before.links.some((old) => old.id === link.id))
    .map(({ id: linkId }) => ({ kind: 'link', linkId } as const));
  for (const at of links) {
    const rail = after.era === 'rail';
    const text = ko ? (rail ? '철도 건설' : '운하 건설') : (rail ? 'Railway' : 'Canal');
    events.push({ id: id(), kind: 'float-text', at, text, tone: 'info' });
  }

  for (const { id: merchantId, locationId, slotIndex, beer } of after.merchants) {
    const old = before.merchants.find((merchant) => merchant.id === merchantId);
    if (old && old.beer > beer) supplies.beer.push({ kind: 'merchant', locationId, slotIndex });
  }

  const destination = built[0] ? slot(built[0]) : links[0];
  let marketRevenue = 0;
  for (const resource of ['coal', 'iron'] as const) {
    const key = resource === 'coal' ? 'coalMarket' : 'ironMarket';
    const prices = (resource === 'coal' ? COAL_MARKET : IRON_MARKET).prices;
    const capacity = prices.length;
    const market = (index: number): FxPointRef => ({ kind: 'market', resource, index });
    // Occupied market sockets form a suffix of the price table.
    for (let n = before[key]; n > after[key]; n--) supplies[resource].push(market(capacity - n));
    const producer = built.find((tile) => tile.industry === resource);
    for (let n = before[key]; n < after[key]; n++) {
      if (producer) marketRevenue += prices[capacity - n - 1]!;
      const from = producer ? slot(producer) : supplies[resource].shift() ?? actor;
      events.push({ id: id(), kind: 'resource-fly', resource, from, to: market(capacity - n - 1), count: 1 });
    }
    // Purchases from the infinite row leave the empty market count unchanged.
    if (!after[key]) {
      const demand = built[0] ? tileDefinition(built[0].industry, built[0].level)[resource]
        : resource === 'coal' && after.era === 'rail' ? links.length : 0;
      while (supplies[resource].length < demand) supplies[resource].push(market(capacity));
    }
  }

  // A second railway can reach a new mine. Match the first cube against the original network.
  if (links.length === 2 && supplies.coal.length === 2) {
    const available = coalSources(before, LINK_BY_ID[links[0]!.linkId].endpoints);
    const first = supplies.coal[0]!;
    const source = first.kind === 'slot' ? `${first.locationId}:${first.slotIndex}` : 'market';
    if (!available.includes(source)) supplies.coal.reverse();
  }

  for (const resource of ['coal', 'iron', 'beer'] as const) {
    supplies[resource].forEach((from, i) => {
      // The second rail alone needs beer. Development takes iron back to the player mat.
      const to = resource === 'beer' ? sales[i] ?? links.at(-1) ?? destination ?? actor
        : links[i] ?? destination ?? actor;
      events.push({ id: id(), kind: 'resource-fly', resource, from, to, count: 1 });
    });
  }

  for (const p of after.players) {
    const old = before.players.find((player) => player.id === p.id);
    if (!old) continue;
    const at = anchor(`player-${p.id}`);
    function transfer(delta: number, other: FxPointRef) {
      if (!delta) return;
      const gain = delta > 0;
      const amount = Math.abs(delta);
      events.push({ id: id(), kind: 'coin-fly', from: gain ? other : at, to: gain ? at : other, amount });
      events.push({ id: id(), kind: 'float-text', at, text: `${gain ? '+' : '-'}£${amount}`,
        tone: gain ? 'money-gain' : 'money-loss' });
    }
    // In a single snapshot the engine can pay for a build, sell its stock and settle the round.
    const acting = p.id === actorId;
    const settled = !after.gameOver && (after.round !== before.round || after.era !== before.era);
    const income = acting && settled && !before.pendingDecision && p.breakdown.shortfall === old.breakdown.shortfall
      ? incomeLevel(p.incomeSpace) : 0;
    const revenue = acting ? marketRevenue : 0;
    const actionCash = p.money - old.money - income - revenue;
    transfer(-Math.max(p.spent - old.spent, -actionCash, 0), acting ? destination ?? bank : bank);
    transfer(Math.max(actionCash, 0) + revenue, bank);
    transfer(income, bank);
    if (p.vp !== old.vp) events.push({ id: id(), kind: 'float-text', at, text: vpText(p.vp - old.vp), tone: 'vp' });
    if (p.incomeSpace !== old.incomeSpace) {
      const text = `${signed(p.incomeSpace - old.incomeSpace)} ${ko ? '수입' : 'Income'}`;
      events.push({ id: id(), kind: 'float-text', at, text, tone: 'income' });
    }

    const returnedWilds = p.id === actorId ? after.wildIndustryDeck.length - before.wildIndustryDeck.length
      + after.wildLocationDeck.length - before.wildLocationDeck.length : 0;
    const played = Math.max(old.hand.length - p.hand.length, p.discardPile.length - old.discardPile.length, returnedWilds);
    if (played > 0) events.push({ id: id(), kind: 'card-fly', from: 'hand', to: 'discard', count: played, playerId: p.id });
  }
  const drawn = before.drawDeck.length - after.drawDeck.length;
  if (drawn > 0 && actorId) {
    events.push({ id: id(), kind: 'card-fly', from: 'deck', to: 'hand', count: drawn, playerId: actorId });
  }

  const banner = transitionBanner(before, after, locale);
  if (banner) events.push(banner);
  return events;
}
