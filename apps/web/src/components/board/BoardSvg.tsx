import { memo, type KeyboardEvent, type ReactNode } from 'react';
import {
  BUILD_LOCATIONS,
  LINKS,
  MERCHANT_LOCATIONS,
  tileDefinition,
  type BoardTile,
  type BrassState,
  type BuildLocationId,
  type LinkId,
  type MerchantBonus,
  type Region,
} from '@boardgame/game-brass-birmingham';
import type { LocalizedText } from '@boardgame/platform-core';
import { Maximize, Minus, Plus } from 'lucide-react';
import {
  bilingual, bilingualLocation, industryName, linkName, locationName, roman, tileName, useLocale, useT, type Locale,
} from '../../i18n';
import { inkOn, playerColor } from '../../lib/colors';
import { BANNER, BOARD_HEIGHT, BOARD_WIDTH, BOXES, LINK_SHAPES, SLOT, slotOffset } from './geometry';
import { Barrel, Cube, IndustryIcon, MerchantGlyph } from './icons';
import { Markets } from './Markets';
import { Cartouche, Terrain } from './Terrain';
import { usePanZoom } from './usePanZoom';

/** Why a place is clickable. `selected` is part of the current draft; `edit` shows no highlight. */
export type Mark = 'build' | 'sell' | 'source' | 'demolish' | 'link' | 'edit' | 'selected';
export interface BoardMarks {
  /** Keyed by `locationId:slotIndex`. */
  slots: ReadonlyMap<string, Mark>;
  links: ReadonlyMap<LinkId, Mark>;
  /** Keyed by merchant space ID. */
  merchants: ReadonlyMap<string, Mark>;
}
export interface BoardProps {
  state: BrassState;
  marks: BoardMarks;
  onSlot(slotId: string): void;
  onLink(linkId: LinkId): void;
  onMerchant(merchantId: string): void;
}

export const REGION_COLORS: Record<Region, string> = {
  teal: '#1c6b66', blue: '#2b5a8f', red: '#9a3327', brown: '#6d4a2b', purple: '#5d3a77',
};
const DISPLAY = 'var(--font-display)';

const isGlowing = (mark: Mark) => mark !== 'selected' && mark !== 'edit';
const markColor = (mark: Mark) => (mark === 'demolish' ? 'var(--rust)' : mark === 'selected' ? 'var(--ink)' : 'var(--glow)');

function buttonProps(mark: Mark | undefined, label: string, onActivate: () => void) {
  if (!mark) return {};
  return {
    role: 'button',
    tabIndex: 0,
    'aria-label': label,
    onClick: onActivate,
    onKeyDown: (event: KeyboardEvent) => {
      if (event.key !== 'Enter' && event.key !== ' ') return;
      event.preventDefault();
      onActivate();
    },
  };
}

/** The two farms have no printed name, so their plates carry a short one. */
const PLATE_NAMES: Record<string, LocalizedText> = {
  'farm-north': { ko: '북부 양조장', en: 'Farm North' },
  'farm-south': { ko: '남부 양조장', en: 'Farm South' },
};
/** Cinzel is wide and Hangul is square; long names shrink to stay inside their plate. */
const fit = (text: string, width: number, max: number) =>
  Math.min(max, (width - 12) / (text.length * (/[가-힣]/.test(text) ? 0.95 : 0.72)));

function Banner({ id, width, color, locale }: { id: string; width: number; color: string; locale: Locale }) {
  const plate = PLATE_NAMES[id];
  const { primary, secondary } = plate ? bilingual(plate, locale) : bilingualLocation(id, locale);
  return (
    <g textAnchor="middle" fill="#fbf6ea" fontFamily={DISPLAY}>
      <path d={`M0 ${BANNER}V6q0-6 6-6h${width - 12}q6 0 6 6v${BANNER - 6}z`} fill={color} />
      <text x={width / 2} y={secondary ? 16 : 21} fontSize={fit(primary, width, 15.5)} fontWeight="700">{primary}</text>
      {secondary && <text x={width / 2} y="26" fontSize={fit(secondary, width, 9.5)} fontWeight="600" opacity="0.92">{secondary}</text>}
    </g>
  );
}

function Pips({ count, x, y }: { count: number; x: number; y: number }) {
  return (
    <>
      {Array.from({ length: count }, (_, i) => (
        <circle key={i} cx={x + i * 10} cy={y} r="3.8" fill="var(--canal)" stroke="#f6f0e2" strokeWidth="1.3" />
      ))}
    </>
  );
}

function PlacedTile({ tile, color }: { tile: BoardTile; color: string }) {
  const def = tileDefinition(tile.industry, tile.level);
  const ink = inkOn(color);
  const mineral = tile.industry === 'coal' || tile.industry === 'iron' ? tile.industry : null;
  return (
    <g className="token" color={tile.flipped ? '#f0eadc' : ink}>
      <rect width={SLOT} height={SLOT} rx="4" fill={playerColor(color)} stroke="#0b0d10" strokeWidth="1.5" />
      {tile.flipped && <path d={`M1 27V5q0-4 4-4h${SLOT - 10}q4 0 4 4v22z`} fill="#14171c" />}
      <text x="5" y="15" fontSize="13" fontWeight="700" fill="currentColor" fontFamily={DISPLAY}>{roman(tile.level)}</text>
      {tile.flipped ? (
        <>
          <IndustryIcon industry={tile.industry} size={21} x={25} y={3} />
          <path d="M8 39 12.5 31h9L26 39l-4.5 8h-9z" fill="#f6efdf" stroke="#0b0d10" strokeWidth="1" />
          <text x="17" y="43.5" fontSize="12.5" fontWeight="700" textAnchor="middle" fill="#1b1e22">{def.vp}</text>
          <Pips count={def.linkIcons} x={33} y={39} />
        </>
      ) : (
        <>
          <IndustryIcon industry={tile.industry} size={26} x={20} y={3} />
          {mineral && Array.from({ length: tile.resources }, (_, i) => (
            <Cube key={i} kind={mineral} size={13} x={4 + (i % 3) * 14.5} y={tile.resources > 3 ? 21 + Math.floor(i / 3) * 14 : 33} />
          ))}
          {tile.industry === 'brewery' && Array.from({ length: tile.resources }, (_, i) => (
            <Barrel key={i} size={14} x={7 + i * 18} y={29} />
          ))}
        </>
      )}
    </g>
  );
}

interface LocationProps extends Pick<BoardProps, 'state' | 'marks' | 'onSlot'> {
  location: typeof BUILD_LOCATIONS[number];
  locale: Locale;
}
function City({ location, state, marks, onSlot, locale }: LocationProps) {
  const t = useT();
  const id = location.id as BuildLocationId;
  const box = BOXES[id];
  const color = 'region' in location ? REGION_COLORS[location.region] : '#5b5a2b';
  return (
    <g transform={`translate(${box.x} ${box.y})`} data-testid={`city-${id}`}>
      <rect width={box.width} height={box.height} rx="6" fill="var(--plate)" stroke={color} strokeWidth="2" style={{ filter: 'drop-shadow(0 2px 3px var(--shadow))' }} />
      <Banner id={id} width={box.width} color={color} locale={locale} />
      {location.slots.map((industries, index) => {
        const slotId = `${id}:${index}`;
        const tile = state.boardTiles.find((x) => x.id === slotId);
        const owner = tile && state.players.find((p) => p.id === tile.ownerId);
        const mark = marks.slots.get(slotId);
        const at = slotOffset(id, index, location.slots.length);
        const contents = tile && owner
          ? `${owner.displayName} ${tileName(tile.industry, tile.level, locale)}${tile.flipped ? ` ${t('board.flipped')}` : ''}`
          : industries.map((i) => industryName(i, locale)).join(' / ');
        const label = `${locationName(id, locale)}: ${contents}`;
        return (
          <g
            key={index}
            transform={`translate(${at.x} ${at.y})`}
            data-testid={`slot-${id}-${index}`}
            data-mark={mark}
            data-tile={tile && `${tile.industry}-${tile.level}`}
            data-flipped={tile?.flipped}
            {...buttonProps(mark, label, () => onSlot(slotId))}
          >
            <title>{label}</title>
            <rect width={SLOT} height={SLOT} rx="4" fill="var(--slot)" stroke="var(--line)" strokeWidth="1.5" />
            {tile && owner ? (
              <PlacedTile key={`${tile.industry}${tile.level}${tile.ownerId}${tile.flipped}`} tile={tile} color={owner.color} />
            ) : (
              <g color="var(--slot-ink)">
                {industries.length === 1 ? (
                  <IndustryIcon industry={industries[0]!} size={32} x={9} y={9} />
                ) : (
                  <>
                    <path d={`M${SLOT - 4} 4 4 ${SLOT - 4}`} stroke="var(--line)" strokeWidth="1.5" />
                    <IndustryIcon industry={industries[0]!} size={23} x={3} y={3} />
                    <IndustryIcon industry={industries[1]!} size={23} x={24} y={24} />
                  </>
                )}
              </g>
            )}
            {mark && (
              <rect opacity={mark === 'edit' ? 0 : undefined} className={`focus-ring ${isGlowing(mark) ? 'board-glow' : ''}`} x="-3" y="-3" width={SLOT + 6} height={SLOT + 6} rx="6" fill="none" stroke={markColor(mark)} strokeWidth="3.5" />
            )}
          </g>
        );
      })}
    </g>
  );
}

function bonusText(bonus: MerchantBonus, t: ReturnType<typeof useT>): string {
  switch (bonus.type) {
    case 'develop': return t('board.developBonus');
    case 'income': return t('board.incomeBonus', { n: bonus.amount });
    case 'vp': return t('board.vpBonus', { n: bonus.amount });
    case 'money': return `+£${bonus.amount}`;
  }
}

const MERCHANT_TILE = 42;
function Merchant({ location, state, marks, onMerchant, locale }: {
  location: typeof MERCHANT_LOCATIONS[number]; locale: Locale;
} & Pick<BoardProps, 'state' | 'marks' | 'onMerchant'>) {
  const t = useT();
  const box = BOXES[location.id];
  const spaces = state.merchants.filter((m) => m.locationId === location.id);
  const pitch = 58;
  const left = (box.width - (location.slotCount - 1) * pitch - MERCHANT_TILE - 11) / 2;
  return (
    <g transform={`translate(${box.x} ${box.y})`} data-testid={`merchant-city-${location.id}`}>
      <rect width={box.width} height={box.height} rx="6" fill="var(--plate)" stroke="var(--brass)" strokeWidth="2.5" style={{ filter: 'drop-shadow(0 2px 3px var(--shadow))' }} />
      <Banner id={location.id} width={box.width} color="#3a3324" locale={locale} />
      {Array.from({ length: location.slotCount }, (_, i) => {
        const space = spaces.find((m) => m.slotIndex === i);
        const mark = space && marks.merchants.get(space.id);
        const goods = !space ? t('board.noMerchant')
          : space.type === 'any' ? t('board.anyGoods')
          : space.type === 'blank' ? t('board.blank')
          : industryName(space.type, locale);
        const label = `${locationName(location.id, locale)}: ${goods}${space ? `, ${t('board.beer', { n: space.beer })}` : ''}`;
        return (
          <g
            key={i}
            transform={`translate(${left + i * pitch} ${BANNER + 4})`}
            data-testid={`merchant-${location.id}-${i}`}
            data-type={space?.type}
            data-beer={space?.beer}
            data-mark={mark}
            {...buttonProps(mark, label, () => onMerchant(space!.id))}
          >
            <title>{label}</title>
            <rect
              width={MERCHANT_TILE} height={MERCHANT_TILE} rx="4"
              fill={space ? '#e9dcbd' : 'none'} stroke="var(--brass)" strokeWidth="1.5"
              strokeDasharray={space ? undefined : '4 4'}
            />
            {space && <g color="#2a2415"><MerchantGlyph type={space.type} size={MERCHANT_TILE} /></g>}
            {space && space.beer > 0 && <g className="token"><Barrel size={18} x={MERCHANT_TILE - 7} y={MERCHANT_TILE - 21} /></g>}
            {mark && <rect className="focus-ring board-glow" x="-3" y="-3" width={MERCHANT_TILE + 6} height={MERCHANT_TILE + 6} rx="6" fill="none" stroke={markColor(mark)} strokeWidth="3.5" />}
          </g>
        );
      })}
      <g transform={`translate(0 ${BANNER + MERCHANT_TILE + 8})`}>
        <g aria-hidden stroke="var(--ink)" strokeWidth="1.8" fill="none">
          <path d="M9 9h15m-4-4 4 4-4 4M24 17H9m4-4-4 4 4 4" />
        </g>
        <Pips count={location.linkIcons} x={36} y={13} />
        <text x={box.width - 8} y="18" textAnchor="end" fontSize="11.5" fontWeight="600" fill="var(--accent-text)">
          <title>{t('board.bonus')}</title>
          {bonusText(location.bonus, t)}
        </text>
      </g>
    </g>
  );
}

function LinkToken({ era, color }: { era: BrassState['era']; color: string }) {
  const ink = inkOn(color);
  return (
    <>
      <rect x="-20" y="-11" width="40" height="22" rx="11" fill={playerColor(color)} stroke="#0b0d10" strokeWidth="1.8" />
      {era === 'canal' ? (
        <path d="M-14 1h28l-4 6h-20zM-8-5H4v5H-8zM6-7h1.8V0H6z" fill={ink} />
      ) : (
        <path d="M-13-7h8v3h9v-3h3v3h5l2 7h-27zM-9 4a2.8 2.8 0 1 0 0 .1zM1 4a2.8 2.8 0 1 0 0 .1zM11 4a2.8 2.8 0 1 0 0 .1z" fill={ink} />
      )}
    </>
  );
}

function Links({ state, marks, onLink, locale }: Pick<BoardProps, 'state' | 'marks' | 'onLink'> & { locale: Locale }) {
  return (
    <>
      {LINK_SHAPES.map((shape, i) => {
        const link = LINKS[i]!;
        const placed = state.links.find((l) => l.id === shape.id);
        const owner = placed && state.players.find((p) => p.id === placed.ownerId);
        const mark = marks.links.get(shape.id);
        const usable = link.era === 'both' || link.era === state.era;
        const rail = link.era === 'rail' || (link.era === 'both' && state.era === 'rail');
        const lines = shape.branch ? `${shape.path}${shape.branch}` : shape.path;
        const label = `${linkName(shape.id, locale)}${owner ? `: ${owner.displayName}` : ''}`;
        return (
          <g
            key={shape.id}
            data-testid={`link-${shape.id}`}
            data-mark={mark}
            data-owner={placed?.ownerId}
            fill="none"
            {...buttonProps(mark, label, () => onLink(shape.id))}
          >
            <title>{label}</title>
            <g opacity={usable || placed ? 1 : 0.42}>
              {rail ? (
                <>
                  <path d={lines} stroke="var(--route-rail-bed)" strokeWidth="13" />
                  <path d={lines} stroke="var(--route-rail)" strokeWidth="11" strokeDasharray="2.5 6" />
                  <path d={lines} stroke="var(--route-rail)" strokeWidth="2.2" />
                </>
              ) : (
                <>
                  <path d={lines} stroke="var(--route-canal-bed)" strokeWidth="13" />
                  <path d={lines} stroke="var(--route-canal)" strokeWidth="2.5" strokeDasharray="11 5" />
                </>
              )}
            </g>
            {mark && mark !== 'edit' && <path className={isGlowing(mark) ? 'board-glow' : ''} d={lines} stroke={markColor(mark)} strokeWidth={mark === 'selected' ? 8 : 4.5} strokeLinecap="round" />}
            {owner && (
              <>
                <path d={lines} stroke="#0b0d10" strokeWidth="13" strokeLinecap="round" />
                <path d={lines} stroke={playerColor(owner.color)} strokeWidth="9" strokeLinecap="round" />
                <g transform={`translate(${shape.mid.x} ${shape.mid.y}) rotate(${shape.angle})`}>
                  <g className="token"><LinkToken era={state.era} color={owner.color} /></g>
                </g>
              </>
            )}
            {mark && <circle opacity={mark === 'edit' ? 0 : undefined} className="focus-ring" cx={shape.mid.x} cy={shape.mid.y} r="11" fill={mark === 'selected' ? 'var(--accent)' : 'var(--plate)'} stroke={markColor(mark)} strokeWidth="3.5" />}
            {mark && <path d={lines} stroke="transparent" strokeWidth="30" pointerEvents="stroke" />}
          </g>
        );
      })}
    </>
  );
}

function Legend() {
  const t = useT();
  const rows: [ReactNode, string][] = [
    [<><path d="M0 0h34" stroke="var(--route-canal-bed)" strokeWidth="13" /><path d="M0 0h34" stroke="var(--route-canal)" strokeWidth="2.5" strokeDasharray="11 5" /></>, t('board.canalLink')],
    [<><path d="M0 0h34" stroke="var(--route-rail-bed)" strokeWidth="13" /><path d="M0 0h34" stroke="var(--route-rail)" strokeWidth="11" strokeDasharray="2.5 6" /><path d="M0 0h34" stroke="var(--route-rail)" strokeWidth="2.2" /></>, t('board.railLink')],
    [<g key="pip"><Pips count={2} x={12} y={0} /></g>, t('mat.links')],
    [<g key="beer"><Barrel size={16} x={9} y={-10} /></g>, t('res.beer')],
    [<path key="trade" d="M6-4h20m-5-4 5 4-5 4M26 5H6m5-4-5 4 5 4" fill="none" stroke="var(--ink)" strokeWidth="1.8" />, t('board.coalMarket')],
  ];
  return (
    <g transform="translate(1088 650)">
      <rect width="176" height="184" rx="6" fill="var(--plate)" stroke="var(--line)" strokeWidth="1.5" />
      {rows.map(([mark, label], i) => (
        <g key={label} transform={`translate(14 ${24 + i * 34})`}>
          {mark}
          <text x="50" y="5" fontSize="14" fill="var(--ink)">{label}</text>
        </g>
      ))}
    </g>
  );
}

/** Memoized apart from the pan and zoom transform, so dragging never re-renders the map. */
const BoardContent = memo(function BoardContent({ state, marks, onSlot, onLink, onMerchant }: BoardProps) {
  const locale = useLocale();
  return (
    <>
      <Terrain />
      <Cartouche state={state} />
      <Links state={state} marks={marks} onLink={onLink} locale={locale} />
      {BUILD_LOCATIONS.map((location) => (
        <City key={location.id} location={location} state={state} marks={marks} onSlot={onSlot} locale={locale} />
      ))}
      {MERCHANT_LOCATIONS.map((location) => (
        <Merchant key={location.id} location={location} state={state} marks={marks} onMerchant={onMerchant} locale={locale} />
      ))}
      <Markets coal={state.coalMarket} iron={state.ironMarket} />
      <Legend />
    </>
  );
});

export function BoardSvg(props: BoardProps) {
  const t = useT();
  const { svg, view, handlers, zoomIn, zoomOut, reset } = usePanZoom();
  return (
    <div className="relative h-full min-h-0 w-full overflow-hidden bg-bg">
      <svg
        ref={svg}
        viewBox={`0 0 ${BOARD_WIDTH} ${BOARD_HEIGHT}`}
        className="board-svg block h-full w-full touch-none select-none"
        role="group"
        aria-label={t('board.label')}
        data-testid="svg-board"
        {...handlers}
      >
        <g transform={`translate(${view.x} ${view.y}) scale(${view.k})`}>
          <BoardContent {...props} />
        </g>
      </svg>
      <div className="absolute right-3 bottom-3 flex gap-1">
        <button type="button" className="btn btn-icon" aria-label={t('board.zoomIn')} title={t('board.zoomIn')} data-testid="board-zoom-in" onClick={zoomIn}><Plus size={17} /></button>
        <button type="button" className="btn btn-icon" aria-label={t('board.zoomOut')} title={t('board.zoomOut')} data-testid="board-zoom-out" onClick={zoomOut}><Minus size={17} /></button>
        <button type="button" className="btn btn-icon" aria-label={t('board.reset')} title={t('board.reset')} data-testid="board-zoom-reset" onClick={reset}><Maximize size={16} /></button>
      </div>
    </div>
  );
}
