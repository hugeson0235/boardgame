import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import {
  LINK_LIMIT, TILE_DEFINITIONS, incomeLevel, type BrassPlayer, type Era, type Industry, type TileDefinition,
} from '@boardgame/game-brass-birmingham';
import { Check, Plus, X } from 'lucide-react';
import { characterName, industryName, roman, useLocale, useT } from '../../i18n';
import { assetUrl } from '../../lib/assets';
import { useDraftStore } from '../../store/draftStore';
import {
  EmptySocket, LinkHex, LockSeal, TileCost, TileFace, TileRewards, VpHex,
} from '../board/RightIndustryDock';
import { CoinIcon } from '../board/TurnOrderTrack';
import { LedgerCorners } from '../ui/LedgerCorners';
import { Medallion } from '../ui/PlayerChip';
import { useFlow } from './ActionFlow';
import { useDevelopToggle } from './ActionWizard';
import { useTileDetails } from './TileArt';
import '../../styles/steam-hud.css';

interface Props {
  open: boolean;
  onClose(): void;
  initialPlayerId?: string;
}

interface StackProps {
  def: TileDefinition;
  era: Era;
  color: string;
  left: number;
  next: boolean;
  picked: number;
  onPick?: () => void;
}

function Stack({ def, era, color, left, next, picked, onPick }: StackProps) {
  const { industry, level } = def;
  const lit = next && !picked && (era === 'canal' ? def.canalEraBuildable : def.railEraBuildable);
  const { produced, facts, edges } = useTileDetails(def, left, lit, era);
  const glow = picked ? '#8ddcca' : 'var(--glow)';
  const ring = lit || onPick ? [`0 0 0 2px ${glow}`, `0 0 12px 2px ${glow}`] : ['0 0 0 1.5px #b9b1a0'];
  return (
    <button
      type="button" data-testid={`fullmat-${industry}-${level}`} data-left={left}
      title={facts} aria-label={facts} disabled={!onPick} data-next={next} aria-pressed={onPick ? picked > 0 : undefined} onClick={onPick}
      className="steam-stack"
    >
      <TileCost def={def} />
      <span className="steam-face">
        {left ? (
          <TileFace def={def} color={color} produced={produced} shadow={[...ring, ...edges, '0 7px 7px #000a'].join(', ')}>
            {left > 1 && <span className="steam-count">×{left}</span>}
            {!def.developable && <LockSeal />}
            {onPick && !picked && <span className="steam-pick"><Plus size={14} strokeWidth={3} /></span>}
            {picked > 0 && <span className="steam-pick" data-on="true"><Check size={15} strokeWidth={3} />{picked > 1 && `×${picked}`}</span>}
          </TileFace>
        ) : <EmptySocket industry={industry} />}
        <span className="steam-level" style={{ marginTop: left * 3 + 1 }}>{roman(level)}</span>
      </span>
      <TileRewards def={def} />
    </button>
  );
}

/**
 * Where each level stands in its works on a wide screen. The manufacturer climbs the left edge and
 * then runs along the top; the coal mine runs along the bottom; the rest rise from the first level.
 */
const FLOORS = ['lg:row-start-4', 'lg:row-start-3', 'lg:row-start-2', 'lg:row-start-1', 'lg:col-start-2 lg:row-start-1'];
const WHARF = [
  'lg:col-start-1 lg:row-start-3', 'lg:col-start-1 lg:row-start-2', 'lg:col-start-1 lg:row-start-1', 'lg:col-start-2 lg:row-start-1',
  'lg:col-start-3 lg:row-start-1', 'lg:col-start-4 lg:row-start-1', 'lg:col-start-5 lg:row-start-1', 'lg:col-start-6 lg:row-start-1',
];

interface Develop {
  picked: number;
  canAdd: boolean;
  set(count: number): void;
}

function IndustryZone({ player, era, industry, develop }: {
  player: BrassPlayer; era: Era; industry: Industry; develop: Develop | null;
}) {
  const locale = useLocale();
  const stack = player.mat[industry];
  const levels = TILE_DEFINITIONS.filter((def) => def.industry === industry);
  const wide = industry === 'manufacturer' || industry === 'coal';
  const places = industry === 'manufacturer' ? WHARF : industry === 'coal' ? [] : FLOORS;
  return (
    <section data-testid={`fullmat-zone-${industry}`} className={`steam-zone ${industry} ${wide ? 'wide' : ''}`}
      role="group" aria-label={industryName(industry, locale)}>
      {levels.map((def, i) => {
        const taken = develop ? stack.slice(0, develop.picked).filter((level) => level === def.level).length : 0;
        const next = stack[develop?.picked ?? 0] === def.level;
        // Tiles leave from the top of the stack. A press takes the next one, and once none can follow it puts them back.
        const onPick = !develop ? undefined
          : next && develop.canAdd ? () => develop.set(develop.picked + 1)
          : taken ? () => develop.set(stack.indexOf(def.level)) : undefined;
        return (
          <div key={def.level} className={places[i]}>
            <Stack
              def={def} era={era} color={player.color} next={next}
              left={stack.filter((level) => level === def.level).length}
              picked={taken} onPick={onPick}
            />
          </div>
        );
      })}
    </section>
  );
}

function PlayerTabs({ selected, select, panelId }: { selected: string; select(id: string): void; panelId: string }) {
  const { state } = useFlow().table;
  const t = useT();
  const locale = useLocale();

  function move(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const n = state.players.length;
    const target = { ArrowLeft: (index + n - 1) % n, ArrowRight: (index + 1) % n, Home: 0, End: n - 1 }[event.key];
    if (target === undefined) return;
    event.preventDefault();
    select(state.players[target]!.id);
    event.currentTarget.parentElement?.querySelectorAll('button')[target]?.focus();
  }

  return (
    <div role="tablist" aria-label={t('tab.mat')} className="steam-tabs-list">
      {state.players.map((p, i) => {
        const active = selected === p.id;
        const links = LINK_LIMIT - state.links.filter((link) => link.ownerId === p.id).length;
        const level = incomeLevel(p.incomeSpace);
        const character = characterName(p.characterId, locale) ?? t('setup.anyCharacter');
        return (
          <button
            key={p.id} type="button" role="tab" id={`${panelId}-tab-${p.id}`} aria-selected={active} aria-controls={panelId}
            tabIndex={active ? 0 : -1} title={`${p.displayName} · ${character}`} data-testid={`fullmat-tab-${p.id}`}
            onClick={() => select(p.id)} onKeyDown={(event) => move(event, i)} className="steam-iron steam-frame steam-seat"
          >
            <Medallion color={p.color} name={p.displayName} characterId={p.characterId} size={48} />
            <span className="min-w-0 flex-1">
              <span className="who">{p.displayName}</span>
              <span className="facts">
                <span title={t('table.vp')}><VpHex />{p.vp}</span>
                <span title={t('table.money')}><CoinIcon />{p.money}</span>
                <span title={t('table.incomeLevel')}><CoinIcon plus />{level > 0 ? `+${level}` : level}</span>
                <span title={t('table.linksLeft', { n: links })}><LinkHex />{links}</span>
              </span>
            </span>
          </button>
        );
      })}
    </div>
  );
}

function OpenMat({ onClose, initialPlayerId }: Omit<Props, 'open'>) {
  const dialog = useRef<HTMLDialogElement>(null);
  const panelId = useId();
  const t = useT();
  const locale = useLocale();
  const { table, busy, resolution, perform } = useFlow();
  const { state, currentId, handOwnerId } = table;
  const [selectedId, select] = useState(initialPlayerId ?? handOwnerId ?? currentId);
  const player = state.players.find((p) => p.id === selectedId) ?? state.players[0]!;
  const reset = useDraftStore((d) => d.reset);
  const kind = useDraftStore((d) => d.kind);
  const developing = kind === 'develop' && table.canAct && !state.pendingDecision;
  const { countOf, canAdd, setCount } = useDevelopToggle();
  const { action, unresolved } = resolution;

  useEffect(() => {
    const el = dialog.current!;
    el.showModal();
    return () => el.close();
  }, []);

  const zone = (industry: Industry) => (
    <IndustryZone key={industry} player={player} era={state.era} industry={industry} develop={developing && player.id === currentId && !busy ? {
      picked: countOf(industry), canAdd: canAdd(industry), set: (count) => setCount(industry, count),
    } : null} />
  );
  async function confirm() {
    // Iron from several works is chosen on the map, where the works are.
    if (unresolved) return onClose();
    if (action && await perform(action)) onClose();
  }

  return (
    <dialog
      ref={dialog} data-testid="physical-mat-modal" aria-label={t('tab.mat')} className="steam-iron steam-mat"
      onCancel={(event) => { event.preventDefault(); onClose(); }}
      onClick={(event) => { if (event.target === event.currentTarget) onClose(); }}
    >
      <div className="steam-mat-layout">
        <div className="steam-mat-side">
          <PlayerTabs selected={player.id} select={select} panelId={panelId} />
        </div>
        <div className="enter steam-mat-frame">
          <button type="button" data-testid="btn-close-mat-modal" onClick={onClose} aria-label={t('ui.close')} title={t('ui.close')} className="steam-close">
            <X size={20} strokeWidth={3} />
          </button>
          <header className="steam-mat-title">
            <h2>{locale === 'ko' ? t('tab.mat') : 'Industries'}</h2>
          </header>
          <div role="tabpanel" id={panelId} aria-labelledby={`${panelId}-tab-${player.id}`} className="steam-yard">
            <img src={assetUrl('assets/player-mat-bg.webp')} alt="" draggable={false} className="steam-yard-scene" data-testid="mat-bg-image" />
            <LedgerCorners />
            {zone('manufacturer')}
            {zone('brewery')}
            {zone('cotton')}
            {zone('pottery')}
            {zone('iron')}
            {zone('coal')}
          </div>
          {developing && (
            <div className="steam-mat-pills" data-testid="fullmat-develop">
              <button type="button" className="steam-pill" disabled={(!action && !unresolved) || busy} data-testid="action-confirm" onClick={() => void confirm()}>
                <Check size={16} aria-hidden />{t('wiz.commit')}
              </button>
              <button type="button" className="steam-pill steam-pill-red" data-testid="action-reset" onClick={() => { reset(); onClose(); }}>
                <X size={16} aria-hidden />{t('ui.cancel')}
              </button>
            </div>
          )}
        </div>
      </div>
    </dialog>
  );
}

export function PhysicalMatModal({ open, onClose, initialPlayerId }: Props) {
  return open ? <OpenMat onClose={onClose} initialPlayerId={initialPlayerId} /> : null;
}
