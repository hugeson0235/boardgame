import { useState, type ReactNode } from 'react';
import {
  ALL_CARDS, BUILD_LOCATIONS, COAL_MARKET, INDUSTRIES, IRON_MARKET, LINKS, TILE_DEFINITIONS, cardName, incomeLevel,
  type BuildLocationId, type Industry, type LinkId, type MerchantType, type SandboxPatch,
} from '@boardgame/game-brass-birmingham';
import { Download, X } from 'lucide-react';
import { industryName, linkName, locationName, roman, useLocale, useT } from '../../i18n';
import { toastError } from '../../store/authStore';
import { useDraftStore } from '../../store/draftStore';
import { useGameStore, type Table } from '../../store/gameStore';
import { useUiStore } from '../../store/uiStore';
import { ImportButton } from '../ui/ImportButton';
import { UndoRedo } from './ActionLog';
import { HandViewer } from './ReplayScrubber';

const MERCHANT_TYPES: MerchantType[] = ['any', 'cotton', 'manufacturer', 'pottery', 'blank'];

function Group({ title, open = false, testId, children }: { title: string; open?: boolean; testId: string; children: ReactNode }) {
  return (
    <details open={open} className="border-t border-line" data-testid={testId}>
      <summary className="px-3 py-2.5 font-semibold">{title}</summary>
      <div className="space-y-3 px-3 pb-4">{children}</div>
    </details>
  );
}
function Row({ label, children }: { label: string; children: ReactNode }) {
  return <label className="grid grid-cols-[7rem_1fr] items-center gap-2"><span className="text-[13px] text-muted">{label}</span>{children}</label>;
}

/** Commits on blur or Enter, so half-typed numbers never reach the game state. */
function NumberInput({ value, max, testId, onCommit }: { value: number; max?: number; testId: string; onCommit(n: number): void }) {
  return (
    <input
      key={value}
      type="number"
      min={0}
      max={max}
      defaultValue={value}
      className="field"
      data-testid={testId}
      onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }}
      onBlur={(e) => {
        const next = Math.trunc(e.target.valueAsNumber);
        const bounded = Number.isFinite(next) ? Math.max(0, Math.min(max ?? 9999, next)) : value;
        if (bounded === value) e.target.value = String(value);
        else onCommit(bounded);
      }}
    />
  );
}

export function SandboxEditorPanel({ table }: { table: Table }) {
  const t = useT();
  const locale = useLocale();
  const { applyPatch, actAs, exportReplay } = useGameStore();
  const toast = useUiStore((s) => s.toast);
  const { editTarget, setEditTarget } = useDraftStore();
  const { state, currentId } = table;
  const [playerId, setPlayerId] = useState(currentId ?? state.players[0]!.id);
  const [placing, setPlacing] = useState<{ industry: Industry; level: number } | null>(null);
  const player = state.players.find((p) => p.id === playerId) ?? state.players[0]!;

  function patch(edit: SandboxPatch | SandboxPatch[]) {
    const outcome = applyPatch(edit);
    if (!outcome.ok) toast(outcome.error, 'error');
  }

  const slotId = editTarget && 'slot' in editTarget ? editTarget.slot : `${BUILD_LOCATIONS[0]!.id}:0`;
  const [locationId, slotText] = slotId.split(':') as [BuildLocationId, string];
  const slotIndex = Number(slotText);
  const allowed = BUILD_LOCATIONS.find((l) => l.id === locationId)!.slots[slotIndex]!;
  const tile = state.boardTiles.find((x) => x.id === slotId);
  const industry = placing && allowed.includes(placing.industry) ? placing.industry : allowed[0]!;
  const levels = TILE_DEFINITIONS.filter((d) => d.industry === industry).map((d) => d.level);
  const level = placing?.industry === industry && levels.includes(placing.level) ? placing.level : levels[0]!;

  const linkId: LinkId = editTarget && 'link' in editTarget ? editTarget.link : LINKS[0]!.id;
  const placedLink = state.links.find((l) => l.id === linkId);
  const nameOf = (id: string) => state.players.find((p) => p.id === id)?.displayName ?? id;
  const hand = player.hand.map((c) => c.id);
  // Each copy is a separate card; offering one free copy per kind keeps the picker short.
  const addable = [...new Map(ALL_CARDS.filter((c) => !hand.includes(c.id)).map((c) => [cardName(c).en, c])).values()];

  const playerSelect = (testId: string) => (
    <select className="field" value={player.id} data-testid={testId} onChange={(e) => setPlayerId(e.target.value)}>
      {state.players.map((p) => <option key={p.id} value={p.id}>{p.displayName}</option>)}
    </select>
  );
  return (
    <div data-testid="sandbox-editor-panel">
      <div className="space-y-3 p-3">
        <Row label={t('sb.actAs')}>
          <select className="field" value={currentId ?? ''} disabled={!currentId || state.pendingDecision !== null} data-testid="sandbox-act-as" onChange={(e) => { actAs(e.target.value); setPlayerId(e.target.value); }}>
            {!currentId && <option value="">–</option>}
            {state.players.map((p) => <option key={p.id} value={p.id}>{p.displayName}</option>)}
          </select>
        </Row>
        <Row label={t('replay.viewing')}><HandViewer table={table} /></Row>
        <button type="button" className="btn w-full" disabled={state.era === 'rail' && !state.gameOver} data-testid="sandbox-rail-jump" onClick={() => patch({ type: 'rail' })}>{t('sb.railJump')}</button>
        <div className="grid grid-cols-2 gap-1.5"><UndoRedo /></div>
      </div>

      <Group title={t('sb.editPlayer')} open testId="sandbox-player">
        <Row label={t('sb.player')}>{playerSelect('sandbox-player-select')}</Row>
        <Row label={`${t('table.money')} (£)`}><NumberInput value={player.money} testId="sandbox-money" onCommit={(money) => patch({ type: 'player', playerId: player.id, money })} /></Row>
        <Row label={t('table.vp')}><NumberInput value={player.vp} testId="sandbox-vp" onCommit={(vp) => patch({ type: 'player', playerId: player.id, vp })} /></Row>
        <Row label={t('table.incomeSpace')}>
          <span className="flex items-center gap-2">
            <NumberInput value={player.incomeSpace} max={99} testId="sandbox-income" onCommit={(incomeSpace) => patch({ type: 'player', playerId: player.id, incomeSpace })} />
            <span className="whitespace-nowrap text-[13px]" data-testid="sandbox-income-level">{t('table.incomeLevel')} {incomeLevel(player.incomeSpace)}</span>
          </span>
        </Row>
      </Group>

      <Group title={`${t('sb.hand')} (${player.hand.length})`} testId="sandbox-hand">
        <Row label={t('sb.player')}>{playerSelect('sandbox-hand-player')}</Row>
        <ul className="flex flex-wrap gap-1.5">
          {player.hand.map((card) => (
            <li key={card.id}>
              <button type="button" className="btn btn-sm" aria-label={`${t('ui.remove')}: ${cardName(card)[locale]}`} onClick={() => patch({ type: 'player', playerId: player.id, hand: hand.filter((id) => id !== card.id) })}>
                {cardName(card)[locale]}<X size={13} />
              </button>
            </li>
          ))}
        </ul>
        <select className="field" value="" aria-label={t('sb.addCard')} data-testid="sandbox-add-card" onChange={(e) => patch({ type: 'player', playerId: player.id, hand: [...hand, e.target.value] })}>
          <option value="" disabled>{t('sb.addCard')}</option>
          {addable.map((card) => <option key={card.id} value={card.id}>{cardName(card)[locale]}</option>)}
        </select>
      </Group>

      <Group title={t('sb.mat')} testId="sandbox-mat">
        <Row label={t('sb.player')}>{playerSelect('sandbox-mat-player')}</Row>
        {INDUSTRIES.map((ind) => (
          <fieldset key={ind}>
            <legend className="mb-1 text-[13px] text-muted">{industryName(ind, locale)}</legend>
            <div className="flex flex-wrap gap-1.5">
              {TILE_DEFINITIONS.filter((d) => d.industry === ind).map((def) => {
                const left = player.mat[ind].filter((l) => l === def.level).length;
                return (
                  <label key={def.level} className="flex items-center gap-1 text-[13px]">
                    <span className="display">{roman(def.level)}</span>
                    <select
                      className="field !w-14 !px-1"
                      value={left}
                      aria-label={`${industryName(ind, locale)} ${roman(def.level)}`}
                      data-testid={`sandbox-mat-${ind}-${def.level}`}
                      onChange={(e) => patch({
                        type: 'player', playerId: player.id,
                        mat: { [ind]: [...player.mat[ind].filter((l) => l !== def.level), ...Array<number>(Number(e.target.value)).fill(def.level)] },
                      })}
                    >
                      {Array.from({ length: def.quantity + 1 }, (_, n) => <option key={n}>{n}</option>)}
                    </select>
                  </label>
                );
              })}
            </div>
          </fieldset>
        ))}
      </Group>

      <Group title={t('sb.markets')} testId="sandbox-markets">
        <Row label={t('board.coalMarket')}>
          <input type="range" min={0} max={COAL_MARKET.prices.length} value={state.coalMarket} aria-valuetext={String(state.coalMarket)} className="accent-[var(--accent)]" data-testid="sandbox-coal" onChange={(e) => patch({ type: 'markets', coal: Number(e.target.value) })} />
        </Row>
        <Row label={t('board.ironMarket')}>
          <input type="range" min={0} max={IRON_MARKET.prices.length} value={state.ironMarket} aria-valuetext={String(state.ironMarket)} className="accent-[var(--accent)]" data-testid="sandbox-iron" onChange={(e) => patch({ type: 'markets', iron: Number(e.target.value) })} />
        </Row>
        <p className="text-[13px]">{t('res.coal')} {state.coalMarket} / 14 · {t('res.iron')} {state.ironMarket} / 10</p>
      </Group>

      <Group title={t('sb.tile')} open testId="sandbox-tile">
        <Row label={t('sb.location')}>
          <select className="field" value={slotId} data-testid="sandbox-slot" onChange={(e) => setEditTarget({ slot: e.target.value })}>
            {BUILD_LOCATIONS.flatMap((l) => l.slots.map((slot, i) => (
              <option key={`${l.id}:${i}`} value={`${l.id}:${i}`}>{l.name[locale]} {i + 1} ({slot.map((x) => industryName(x, locale)).join('/')})</option>
            )))}
          </select>
        </Row>
        {tile ? (
          <>
            <p className="font-semibold">{nameOf(tile.ownerId)} · {industryName(tile.industry, locale)} {roman(tile.level)}{tile.flipped && ` (${t('board.flipped')})`}</p>
            <div className="flex gap-2">
              <button type="button" className="btn flex-1" data-testid="sandbox-flip-tile" onClick={() => patch({ type: 'flip_tile', tileId: tile.id })}>{t('sb.flip')}</button>
              <button type="button" className="btn flex-1" data-testid="sandbox-remove-tile" onClick={() => patch({ type: 'remove_tile', tileId: tile.id })}>{t('ui.remove')}</button>
            </div>
          </>
        ) : (
          <>
            <Row label={t('sb.owner')}>{playerSelect('sandbox-tile-owner')}</Row>
            <Row label={t('wiz.industry')}>
              <span className="flex gap-2">
                <select className="field" value={industry} aria-label={t('wiz.industry')} data-testid="sandbox-tile-industry" onChange={(e) => setPlacing({ industry: e.target.value as Industry, level: 1 })}>
                  {allowed.map((x) => <option key={x} value={x}>{industryName(x, locale)}</option>)}
                </select>
                <select className="field !w-20" value={level} aria-label={t('mat.lv')} data-testid="sandbox-tile-level" onChange={(e) => setPlacing({ industry, level: Number(e.target.value) })}>
                  {levels.map((l) => <option key={l} value={l}>{roman(l)}</option>)}
                </select>
              </span>
            </Row>
            <button type="button" className="btn w-full" data-testid="sandbox-place-tile" onClick={() => patch({ type: 'place_tile', locationId, slotIndex, ownerId: player.id, industry, level })}>{t('sb.place')}</button>
          </>
        )}
      </Group>

      <Group title={t('sb.link')} open testId="sandbox-link">
        <Row label={t('sb.link')}>
          <select className="field" value={linkId} data-testid="sandbox-link-select" onChange={(e) => setEditTarget({ link: e.target.value as LinkId })}>
            {LINKS.map((l) => <option key={l.id} value={l.id}>{linkName(l.id, locale)}</option>)}
          </select>
        </Row>
        {!placedLink && <Row label={t('sb.owner')}>{playerSelect('sandbox-link-owner')}</Row>}
        <div className="flex items-center gap-2">
          <span className="flex-1">{placedLink ? nameOf(placedLink.ownerId) : t('sb.free')}</span>
          {placedLink
            ? <button type="button" className="btn" data-testid="sandbox-remove-link" onClick={() => patch({ type: 'remove_link', linkId })}>{t('ui.remove')}</button>
            : <button type="button" className="btn" data-testid="sandbox-place-link" onClick={() => patch({ type: 'place_link', linkId, ownerId: player.id })}>{t('sb.place')}</button>}
        </div>
      </Group>

      <Group title={t('sb.merchants')} testId="sandbox-merchants">
        {state.merchants.map((m) => (
          <div key={m.id} className="grid grid-cols-[7rem_1fr_auto] items-center gap-2">
            <span className="text-[13px]">{locationName(m.locationId, locale)} {m.slotIndex + 1}</span>
            <select className="field" value={m.type} aria-label={`${locationName(m.locationId, locale)} ${m.slotIndex + 1}`} data-testid={`sandbox-merchant-${m.id}`} onChange={(e) => patch({ type: 'merchant', merchantId: m.id, merchantType: e.target.value as MerchantType })}>
              {MERCHANT_TYPES.map((type) => (
                <option key={type} value={type}>{type === 'any' ? t('board.anyGoods') : type === 'blank' ? t('board.blank') : industryName(type, locale)}</option>
              ))}
            </select>
            <label className="flex items-center gap-1 text-[13px]">
              <input type="checkbox" className="size-4 accent-[var(--accent)]" checked={m.beer > 0} disabled={m.type === 'blank'} data-testid={`sandbox-merchant-beer-${m.id}`} onChange={(e) => patch({ type: 'merchant', merchantId: m.id, beer: e.target.checked ? 1 : 0 })} />
              {t('sb.beer')}
            </label>
          </div>
        ))}
      </Group>

      <Group title={t('sb.files')} open testId="sandbox-files">
        <div className="flex gap-2">
          <ImportButton className="btn flex-1" />
          <button type="button" className="btn flex-1" data-testid="btn-export-json" onClick={() => exportReplay().catch(toastError)}><Download size={15} />{t('table.exportJson')}</button>
        </div>
      </Group>
    </div>
  );
}
