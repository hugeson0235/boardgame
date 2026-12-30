import type { CSSProperties, ReactNode } from 'react';
import {
  tileDefinition, type BrassState, type Era, type Industry, type TileDefinition,
} from '@boardgame/game-brass-birmingham';
import { Check, Lightbulb } from 'lucide-react';
import { industryName, roman, tileName, useLocale, useT } from '../../i18n';
import { playerColor } from '../../lib/colors';
import { useDraftStore } from '../../store/draftStore';
import { useFlow } from '../game/ActionFlow';
import { useDevelopToggle } from '../game/ActionWizard';
import { useTileDetails } from '../game/TileArt';
import { IndustryThumb } from './IndustryArt';
import { Barrel, Cube, IndustryIcon } from './icons';
import '../../styles/steam-hud.css';

/** Blue enamel in a gold rim. Without a value it stands for victory points as such. */
export function VpHex({ value }: { value?: number | string }) {
  const locale = useLocale();
  const text = value === undefined ? (locale === 'en' ? 'VP' : null) : String(value);
  return (
    <svg viewBox="0 0 26 28" className="steam-hex" aria-hidden>
      <path d="M13 1 24.4 7.5v13L13 27 1.6 20.5v-13z" fill="#d9b66c" stroke="#120c06" strokeWidth="1" />
      <path d="M13 3.2 22.4 8.6v10.8L13 24.8 3.6 19.4V8.6z" fill="#273f80" />
      <path d="M13 3.2 22.4 8.6 13 14 3.6 8.6z" fill="#fff" opacity="0.14" />
      {text === null
        ? <path d="m13 7.4 2 4.3 4.7.6-3.4 3.2.9 4.7L13 17.9l-4.2 2.3.9-4.7-3.4-3.2 4.7-.6z" fill="#fff3d2" />
        : <text x="13" y={typeof value === 'number' ? 19 : 17.6} fontSize={typeof value === 'string' ? 9.5 : value === undefined ? 10.5 : text.length > 1 ? 13 : 15} fill="#fff8e6">{text}</text>}
    </svg>
  );
}

/** A white arrow rising from a gold coin: how far the income marker moves. */
export function IncomeArrow({ value }: { value?: number }) {
  return (
    <svg viewBox="0 0 28 30" className="steam-arrow" aria-hidden>
      <path d="M5 21v4.6c0 2 4 3.6 9 3.6s9-1.6 9-3.6V21z" fill="#c48d2e" stroke="#2f1c08" strokeWidth="1" />
      <ellipse cx="14" cy="21.4" rx="9" ry="3.6" fill="#f2cd70" stroke="#2f1c08" strokeWidth="0.8" />
      <path d="M14 1 27 13.6h-5.4V23H6.4v-9.4H1z" fill="#fffaf0" stroke="#2f1c08" strokeWidth="1.2" strokeLinejoin="round" />
      {value !== undefined && <text x="14" y="19.4" fontSize="14.5" fill="#22150a">{value}</text>}
    </svg>
  );
}

export function LinkHex() {
  return (
    <svg viewBox="0 0 26 28" aria-hidden>
      <path d="M13 1 24.4 7.5v13L13 27 1.6 20.5v-13z" fill="#d9b66c" stroke="#120c06" strokeWidth="1" />
      <path d="M13 3.6 22 8.8v10.4l-9 5.2-9-5.2V8.8z" fill="#2c5c92" />
      <path d="M8.6 14h8.8" stroke="#eef5ff" strokeWidth="2.4" />
      <circle cx="8" cy="14" r="2.9" fill="#eef5ff" /><circle cx="18" cy="14" r="2.9" fill="#eef5ff" />
    </svg>
  );
}

/** Half water, half paper for the canals; half steel, half gold for the railways. */
export function EraBadge({ era, label }: { era: Era; label?: string }) {
  return <span className="steam-era" data-era={era} {...(label ? { role: 'img', 'aria-label': label, title: label } : { 'aria-hidden': true })} />;
}

/** What a tile costs, as printed to its left. */
export function TileCost({ def }: { def: TileDefinition }) {
  const t = useT();
  return (
    <span className="steam-side">
      <span className="steam-coin">{def.cost}</span>
      {def.coal + def.iron > 0 && (
        <span className="cubes">
          {Array.from({ length: def.coal }, (_, i) => <Cube key={`c${i}`} kind="coal" />)}
          {Array.from({ length: def.iron }, (_, i) => <Cube key={`i${i}`} kind="iron" />)}
        </span>
      )}
      {!def.railEraBuildable && <EraBadge era="canal" label={t('mat.canalOnly')} />}
      {!def.canalEraBuildable && <EraBadge era="rail" label={t('mat.railOnly')} />}
    </span>
  );
}

/** What a tile earns once flipped, as printed to its right. */
export function TileRewards({ def }: { def: TileDefinition }) {
  return (
    <span className="steam-side">
      <VpHex value={def.vp} />
      <IncomeArrow value={def.incomeAdvance} />
      <span className="steam-links">{Array.from({ length: def.linkIcons }, (_, i) => <LinkHex key={i} />)}</span>
    </span>
  );
}

export function LockSeal() {
  const t = useT();
  return (
    <span role="img" title={t('mat.locked')} aria-label={t('mat.locked')} className="steam-lock">
      <Lightbulb strokeWidth={2.6} aria-hidden />
    </span>
  );
}

/** The counter itself: the works in the player's color, the beer it needs and what it yields. */
export function TileFace({ def, color, produced, shadow, children }: {
  def: TileDefinition; color: string; produced: number; shadow?: string; children?: ReactNode;
}) {
  const { industry } = def;
  return (
    <span className="steam-tile" style={{ '--seat': playerColor(color), boxShadow: shadow } as CSSProperties}>
      <span className="art"><IndustryThumb industry={industry} cut className="size-full" /></span>
      {def.beerToFlip > 0 && (
        <span className="steam-badge" data-at="beer">{Array.from({ length: def.beerToFlip }, (_, i) => <Barrel key={i} />)}</span>
      )}
      {produced > 0 && (
        <span className="steam-badge" data-at="yield">
          {produced}{industry === 'coal' || industry === 'iron' ? <Cube kind={industry} /> : <Barrel />}
        </span>
      )}
      {children}
    </span>
  );
}
export function EmptySocket({ industry }: { industry: Industry }) {
  return <span className="steam-tile" data-empty="true"><IndustryIcon industry={industry} /></span>;
}

const ORDER: Industry[] = ['brewery', 'coal', 'iron', 'cotton', 'manufacturer', 'pottery'];

/** The top tile of one stack. While developing, a press on it adds the tile or puts it back. */
function RailTile({ industry, stack, era, color, picked, onDevelop }: {
  industry: Industry; stack: number[]; era: Era; color: string; picked: number; onDevelop?: () => void;
}) {
  const t = useT();
  const locale = useLocale();
  const level = stack[0];
  const def = level === undefined ? null : tileDefinition(industry, level);
  const facts = def ? null : `${industryName(industry, locale)} · ${t('mat.none')}`;
  return (
    <span className="steam-rail-tile" data-testid={`dock-industry-${industry}`} data-level={level ?? 0} title={facts ?? undefined}
      data-blocked={def ? !(era === 'canal' ? def.canalEraBuildable : def.railEraBuildable) : undefined}
      data-develop={onDevelop ? (picked ? 'picked' : 'open') : undefined}>
      {def ? <NextTile def={def} left={stack.filter((l) => l === level).length} era={era} color={color} picked={picked} /> : (
        <>
          <span className="steam-side" />
          <span className="steam-face" aria-hidden>
            <EmptySocket industry={industry} />
            <span className="steam-level">–</span>
          </span>
        </>
      )}
      {onDevelop && def && (
        <button type="button" data-testid={`develop-${industry}`} aria-pressed={picked > 0}
          aria-label={`${t('action.develop')}: ${tileName(industry, def.level, locale)}`}
          onClick={(event) => { event.stopPropagation(); onDevelop(); }} />
      )}
    </span>
  );
}

function NextTile({ def, left, era, color, picked }: { def: TileDefinition; left: number; era: Era; color: string; picked: number }) {
  const { produced, facts } = useTileDetails(def, left, true, era);
  return (
    <>
      <TileCost def={def} />
      <span className="steam-face" title={facts} aria-hidden>
        <TileFace def={def} color={color} produced={produced}>
          {!def.developable && <LockSeal />}
          {picked > 0 && <span className="steam-pick" data-on="true"><Check size={15} strokeWidth={3} />{picked > 1 && `×${picked}`}</span>}
        </TileFace>
        <span className="steam-level">{roman(def.level)}</span>
      </span>
      <TileRewards def={def} />
    </>
  );
}

export interface RightIndustryDockProps {
  state: BrassState;
  playerId: string | null;
  drawerOpen: boolean;
  onOpenMat(playerId?: string): void;
}

/**
 * The next tile of every industry and nothing else. The whole rail is one button that opens the full
 * mat; while its owner develops, the tiles that can go take the press themselves.
 */
export function RightIndustryDock({ state, playerId, drawerOpen, onOpenMat }: RightIndustryDockProps) {
  const t = useT();
  const { table, busy } = useFlow();
  const id = playerId ?? state.turnOrder[0];
  const player = state.players.find((p) => p.id === id) ?? state.players[0]!;
  const developing = useDraftStore((s) => s.kind === 'develop') && table.canAct && player.id === table.currentId && !busy;
  const { countOf, canAdd, setCount } = useDevelopToggle();
  const tiles = ORDER.map((industry) => {
    const picked = developing ? countOf(industry) : 0;
    return (
      <RailTile key={industry} industry={industry} stack={player.mat[industry]} era={state.era} color={player.color} picked={picked}
        onDevelop={developing && (picked || canAdd(industry)) ? () => setCount(industry, picked ? 0 : 1) : undefined} />
    );
  });
  const open = () => onOpenMat(player.id);
  const name = `${player.displayName} · ${t('hand.openMat')} (M)`;
  return (
    <aside className="steam-iron steam-frame steam-rail pointer-events-auto" data-testid="right-industry-dock"
      data-drawer={drawerOpen} data-player={player.id} aria-label={`${player.displayName} · ${t('mat.nextTile')}`}>
      {developing
        ? <div className="steam-rail-open" data-testid="btn-open-mat" role="group" aria-label={t('action.develop')} onClick={open}>{tiles}</div>
        : (
          <button type="button" className="steam-rail-open" data-testid="btn-open-mat" aria-haspopup="dialog" aria-keyshortcuts="M"
            aria-label={name} onClick={open}>{tiles}</button>
        )}
    </aside>
  );
}
