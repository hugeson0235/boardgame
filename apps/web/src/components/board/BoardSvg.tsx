import { memo, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode, type RefObject } from 'react';
import {
  BUILD_LOCATIONS,
  LINKS,
  MERCHANT_LOCATIONS,
  tileDefinition,
  type BoardTile,
  type BrassPlayer,
  type BrassState,
  type BuildLocationId,
  type Industry,
  type LinkId,
  type MerchantBonus,
  type MerchantSpace,
  type MerchantType,
  type Region,
} from '@boardgame/game-brass-birmingham';
import type { LocalizedText } from '@boardgame/platform-core';
import {
  bilingual, bilingualLocation, industryName, linkName, locationName, roman, tileName, useLocale, useT, type Locale,
} from '../../i18n';
import { playerColor } from '../../lib/colors';
import { BOXES, LINK_SHAPES, MAP_CENTER, MAP_HEIGHT, MAP_WIDTH, MERCHANT_WIDTH, RIBBON, SLOT, TAIL, slotOffset } from './geometry';
import { Barrel, Cube } from './icons';
import { CanalBargeArt, IndustryArt, IndustryCutout, MerchantHandshakeArt, SteamLocoArt } from './IndustryArt';
import { hoverTarget, hoverText, type OnHover, type SteamHoverInfo } from './SteamHoverCard';
import { Terrain } from './Terrain';
import { usePanZoom, type CameraHandle } from './usePanZoom';
import '../../styles/steam-bottom.css';

/**
 * Why a place is clickable. `selected` is part of the current draft. `edit` shows no highlight, and
 * neither does `quiet`: a legal place while no action is chosen, which answers a press but never glows.
 */
export type Mark = 'quiet' | 'build' | 'sell' | 'source' | 'demolish' | 'link' | 'edit' | 'selected';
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
  fullBleed?: boolean;
  svgRef?: RefObject<SVGSVGElement | null>;
  cameraRef?: RefObject<CameraHandle | null>;
  networkOverlay?: ReactNode;
  overlay?: ReactNode;
  extraOverlay?: ReactNode;
  /** Told what the pointer rests on, for a `SteamHoverCard`. The browser's own tooltips step aside for it. */
  onHover?: OnHover;
}

export const REGION_COLORS: Record<Region, string> = {
  teal: '#1c6b66', blue: '#2b5a8f', red: '#9a3327', brown: '#6d4a2b', purple: '#5d3a77',
};
const DISPLAY = 'var(--font-display)';

const isLit = (mark: Mark) => mark !== 'edit' && mark !== 'quiet';
const isGlowing = (mark: Mark) => mark !== 'selected' && isLit(mark);
/** What the page reports as marked. A quiet place is reported as nothing at all. */
const shownMark = (mark: Mark | undefined) => (mark === 'quiet' ? undefined : mark);
/** Emerald for what can be chosen, warm ivory for what has been. The glow is a second, wider stroke that never moves. */
export const LEGAL = { ring: '#58ff8a', halo: '#3ce86c' };
const markColor = (mark: Mark) => (mark === 'demolish' ? 'var(--rust)' : mark === 'selected' ? '#ffe49c' : LEGAL.ring);
const haloColor = (mark: Mark) => (mark === 'demolish' ? 'var(--rust)' : mark === 'selected' ? '#e9a93c' : LEGAL.halo);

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

/** Names a place: with the browser's tooltip, or for assistive technology alone once hover cards take its part. */
const Tooltip = ({ onHover, children }: { onHover: OnHover | undefined; children: string }) => (onHover ? null : <title>{children}</title>);
const named = (onHover: OnHover | undefined, mark: Mark | undefined, label: string) =>
  (onHover && !mark ? { role: 'img', 'aria-label': label } : {});

/** The two farms have no printed name, so their ribbons carry a short one. */
const SHORT_NAMES: Record<string, LocalizedText> = {
  'farm-north': { ko: '북부 양조장', en: 'Farm North' },
  'farm-south': { ko: '남부 양조장', en: 'Farm South' },
};
/** Cinzel is wide and Hangul is square; long names shrink to stay inside their ribbon. */
const fit = (text: string, width: number, max: number) =>
  Math.min(max, (width - 12) / [...text].reduce((sum, c) => sum + (/[가-힣]/.test(c) ? 0.95 : c === ' ' ? 0.4 : 0.72), 0));

/**
 * One centered line. The overview sets it larger, on the same optical center: a third of the size
 * lies above the baseline for capitals, a little more for the taller Hangul.
 */
function PlaceName({ text, locale, x, middle, width, size, farSize }: {
  text: string; locale: Locale; x: number; middle: number; width: number; size: number; farSize: number;
}) {
  const rise = locale === 'ko' ? 0.37 : 0.35;
  const fontSize = fit(text, width, size);
  const far = fit(text, width + 4, farSize);
  return (
    <text className="place-name" x={x} y={middle + fontSize * rise} fontSize={fontSize} fontWeight="700"
      style={{ '--far-size': `${far}px`, '--far-shift': `${(far - fontSize) * rise}px` } as CSSProperties}>{text}</text>
  );
}
const FAR_BELOW = 0.95;

const placeName = (id: string, locale: Locale) => {
  const short = SHORT_NAMES[id];
  return (short ? bilingual(short, locale) : bilingualLocation(id, locale)).primary;
};

/** Shared by every socket and shield, in each one's own coordinates. */
const SHIELD = 'M0 3Q0 0 3 0H43Q46 0 46 3V26Q46 50 23 50Q0 50 0 26z';
const SHIELD_WINDOW = 'M4.5 5.5Q4.5 4.5 5.5 4.5H40.5Q41.5 4.5 41.5 5.5V26Q41.5 45.5 23 45.5Q4.5 45.5 4.5 26z';
const INSET = 4.5;
const WINDOW = SLOT - INSET * 2;
const BoardDefs = () => (
  <defs>
    <clipPath id="half-first"><path d={`M${INSET} ${INSET}H${SLOT - INSET}L${INSET} ${SLOT - INSET}z`} /></clipPath>
    <clipPath id="half-second"><path d={`M${SLOT - INSET} ${SLOT - INSET}V${INSET}L${INSET} ${SLOT - INSET}z`} /></clipPath>
    <clipPath id="shield-window"><path d={SHIELD_WINDOW} /></clipPath>
    <linearGradient id="burnished" x2="1" y2="1">
      <stop offset="0" stopColor="#f3dca0" /><stop offset="0.35" stopColor="#b98c43" /><stop offset="0.65" stopColor="#7a5722" /><stop offset="1" stopColor="#d8b46a" />
    </linearGradient>
    <linearGradient id="emblem" x2="0" y2="1">
      <stop offset="0" stopColor="#f6e2ac" /><stop offset="0.5" stopColor="#d5ab5a" /><stop offset="1" stopColor="#a87b2f" />
    </linearGradient>
    <linearGradient id="wrought" x2="0" y2="1">
      <stop offset="0" stopColor="#3d444c" /><stop offset="1" stopColor="#15181c" />
    </linearGradient>
    <linearGradient id="umber" x2="0" y2="1"><stop offset="0" stopColor="#d2a45a" /><stop offset="1" stopColor="#6b4519" /></linearGradient>
    <linearGradient id="pewter" x2="0" y2="1"><stop offset="0" stopColor="#7c848b" /><stop offset="1" stopColor="#2f353a" /></linearGradient>
    <linearGradient id="ribbon-sheen" x2="0" y2="1">
      <stop offset="0" stopColor="#fff" stopOpacity="0.2" /><stop offset="0.45" stopColor="#fff" stopOpacity="0" /><stop offset="1" stopColor="#000" stopOpacity="0.28" />
    </linearGradient>
    <linearGradient id="tile-band" x2="0" y2="1">
      <stop offset="0" stopColor="#fff" stopOpacity="0.26" /><stop offset="0.3" stopColor="#fff" stopOpacity="0.05" /><stop offset="1" stopColor="#000" stopOpacity="0.12" />
    </linearGradient>
    <radialGradient id="tile-field" cy="0.42" r="0.72">
      <stop offset="0" stopColor="#fff" stopOpacity="0.34" /><stop offset="0.5" stopColor="#fff" stopOpacity="0.04" /><stop offset="1" stopColor="#000" stopOpacity="0.36" />
    </radialGradient>
    <radialGradient id="token-well" r="0.6">
      <stop offset="0" stopColor="#3a4149" /><stop offset="0.6" stopColor="#191d22" /><stop offset="1" stopColor="#0a0c0e" />
    </radialGradient>
    <linearGradient id="token-bevel" x2="0" y2="1">
      <stop offset="0" stopColor="#fff" stopOpacity="0.42" /><stop offset="0.12" stopColor="#fff" stopOpacity="0.1" /><stop offset="0.3" stopColor="#fff" stopOpacity="0" /><stop offset="0.62" stopColor="#000" stopOpacity="0" /><stop offset="1" stopColor="#000" stopOpacity="0.44" />
    </linearGradient>
    <radialGradient id="socket-depth" r="0.74">
      <stop offset="0.5" stopColor="#0b0d10" stopOpacity="0" /><stop offset="1" stopColor="#0b0d10" stopOpacity="0.5" />
    </radialGradient>
  </defs>
);

const BAND = RIBBON - 4;
/** A swallowtail ribbon: notched tails behind, folded under a flat band that carries the name. */
function Ribbon({ id, width, color, locale }: { id: string; width: number; color: string; locale: Locale }) {
  const tail = (
    <>
      <path d={`M12 4.5H${-TAIL}l7.5 12.7-7.5 12.8H12z`} fill={color} stroke="#0b0d10" strokeWidth="1.2" strokeLinejoin="round" />
      <path d={`M12 4.5H${-TAIL}l7.5 12.7-7.5 12.8H12z`} fill="#000" opacity="0.3" />
      <path d={`M9 6.7H${-TAIL + 4}l6.1 10.5-6.1 10.6H9`} fill="none" stroke="#d8b46a" strokeWidth="0.8" opacity="0.85" />
      <path d={`M0 ${BAND}h10v4z`} fill="#0b0d10" />
    </>
  );
  return (
    <g textAnchor="middle" fill="#fdf8ec" fontFamily={DISPLAY}>
      <path d={`M${-TAIL} 8H${width + TAIL}V33H${-TAIL}z`} fill="#000" opacity="0.28" />
      {tail}
      <g transform={`translate(${width} 0) scale(-1 1)`}>{tail}</g>
      <rect width={width} height={BAND} rx="1" fill={color} stroke="#0b0d10" strokeWidth="1.2" />
      <rect width={width} height={BAND} rx="1" fill="url(#ribbon-sheen)" />
      <path d={`M1.5 2h${width - 3}M1.5 ${BAND - 2}h${width - 3}`} stroke="#e3c37e" strokeWidth="0.9" />
      <PlaceName text={placeName(id, locale)} locale={locale} x={width / 2} middle={BAND / 2} width={width + 4}
        size={locale === 'ko' ? 18 : 15} farSize={locale === 'ko' ? 21 : 19} />
    </g>
  );
}

/** Canal-blue enamel in a brass ring: victory points for each adjacent link. */
export function Pips({ count, x, y, r = 4.6 }: { count: number; x: number; y: number; r?: number }) {
  return (
    <>
      {Array.from({ length: count }, (_, i) => (
        <g key={i} transform={`translate(${x + i * (r * 2 + 1.4)} ${y})`}>
          <circle r={r} fill="#e6c987" stroke="#120d06" strokeWidth="0.9" />
          <circle r={r * 0.7} fill="#2f7fae" stroke="#123448" strokeWidth="0.6" />
          <path d={`M${-r * 0.4}-${r * 0.28}a${r * 0.5} ${r * 0.5} 0 0 1 ${r * 0.45}-${r * 0.22}`} fill="none" stroke="#dff3ff" strokeWidth="0.9" strokeLinecap="round" />
        </g>
      ))}
    </>
  );
}

/** A space printed on the board: an iron rim, a brass bead, and the industries it takes, sunk below. */
function Socket({ industries }: { industries: Industry[] }) {
  const [first, second] = industries;
  return (
    <>
      <rect width={SLOT} height={SLOT} rx="4" fill="#0b0d10" />
      <rect x="1.8" y="1.8" width={SLOT - 3.6} height={SLOT - 3.6} rx="3" fill="#2c3339" stroke="url(#burnished)" strokeWidth="1.7" />
      <rect x="3.6" y="3.6" width={SLOT - 7.2} height={SLOT - 7.2} rx="2" fill="#232a30" stroke="#0b0d10" strokeWidth="1.2" />
      {second ? (
        <>
          <g clipPath="url(#half-first)"><IndustryArt industry={first!} x={INSET - 2} y={INSET - 2} size={36} opacity={0.94} /></g>
          <g clipPath="url(#half-second)"><IndustryArt industry={second} x={SLOT - INSET - 34} y={SLOT - INSET - 34} size={36} opacity={0.94} /></g>
        </>
      ) : <IndustryArt industry={first!} x={INSET} y={INSET} size={WINDOW} opacity={0.88} />}
      <rect x={INSET} y={INSET} width={WINDOW} height={WINDOW} fill="url(#socket-depth)" opacity={second ? 0.55 : 1} />
      {second && (
        <>
          <path d={`M${SLOT - INSET} ${INSET}L${INSET} ${SLOT - INSET}`} stroke="#0b0d10" strokeWidth="3.4" />
          <path d={`M${SLOT - INSET} ${INSET}L${INSET} ${SLOT - INSET}`} stroke="#d8b46a" strokeWidth="1.3" />
        </>
      )}
      <path d={`M${INSET + 0.8} ${SLOT - INSET}V${INSET + 0.8}H${SLOT - INSET}`} fill="none" stroke="#000" strokeOpacity="0.6" strokeWidth="2.4" />
      <path d={`M${INSET} ${SLOT - INSET}H${SLOT - INSET}V${INSET}`} fill="none" stroke="#fff" strokeOpacity="0.16" strokeWidth="0.9" />
    </>
  );
}

/** A cube on a dark setting of its own, so that it reads on any player's color. */
function TileCube({ kind, x, y, size }: { kind: 'coal' | 'iron'; x: number; y: number; size: number }) {
  const s = size / 10;
  return (
    <>
      <path d={`M${x + 5 * s} ${y - 0.9}l${5 * s} ${2.6 * s}v${5.4 * s}l${-5 * s} ${2.7 * s}l${-5 * s} ${-2.7 * s}v${-5.4 * s}z`} fill="#07090b" opacity="0.82" />
      <Cube kind={kind} size={size} x={x} y={y} />
    </>
  );
}
/** The navy hexagon of a scoring track, in which a flipped tile shows what it is worth. */
const hexagon = (r: number) => `M0 ${-r}L${r * 0.89} ${-r * 0.5}V${r * 0.5}L0 ${r}L${-r * 0.89} ${r * 0.5}V${-r * 0.5}z`;
const Hex = ({ x, y, r, children }: { x: number; y: number; r: number; children: ReactNode }) => (
  <g transform={`translate(${x} ${y})`}>
    <path d={hexagon(r)} transform="translate(0.6 1.4)" fill="#000" opacity="0.5" />
    <path d={hexagon(r)} fill="#1c3068" stroke="#0b0d10" strokeWidth="2.6" strokeLinejoin="round" />
    <path d={hexagon(r)} fill="none" stroke="#e8c578" strokeWidth="1.3" strokeLinejoin="round" />
    {children}
  </g>
);
const CORNER = 'M5 16V8.5Q5 4.5 9 4.5H16.5M7.8 13.5V9.5Q7.8 7.3 10 7.3H14';

/**
 * A thick cardboard counter. While it works, its miniature stands on a band of its owner's color. Once it
 * flips, that color fills the whole face inside gold corners.
 */
function PlacedTile({ tile, color }: { tile: BoardTile; color: string }) {
  const def = tileDefinition(tile.industry, tile.level);
  const mineral = tile.industry === 'coal' || tile.industry === 'iron' ? tile.industry : null;
  const paint = playerColor(color);
  const long = roman(tile.level).length > 3;
  const perRow = tile.resources > 3 ? Math.ceil(tile.resources / 2) : tile.resources;
  const numeral = (
    <>
      <rect x="2.5" y="2" width={long ? 23 : 17} height="15" rx="2.5" fill="#0d1014" stroke="url(#burnished)" strokeWidth="1.2" />
      <text x={long ? 14 : 11} y="13.5" fontSize="11" fontWeight="700" textAnchor="middle" fill="#f7e4b2" fontFamily={DISPLAY}>{roman(tile.level)}</text>
    </>
  );
  return (
    <g key={String(tile.flipped)} className={tile.flipped ? 'tile-flip' : 'tile-land'}>
      <rect x="-1.5" y="6" width={SLOT + 3} height={SLOT} rx="5" fill="#000" opacity="0.46" />
      <rect y="3" width={SLOT} height={SLOT} rx="4" fill={paint} stroke="#0b0d10" strokeWidth="1.5" />
      <rect y="3" width={SLOT} height={SLOT} rx="4" fill="#000" opacity="0.58" />
      <rect y="-0.5" width={SLOT} height={SLOT} rx="4" fill={paint} stroke="#0b0d10" strokeWidth="1.4" />
      {tile.flipped ? (
        <>
          <rect y="-0.5" width={SLOT} height={SLOT} rx="4" fill="url(#tile-field)" />
          <rect x="2.6" y="2.1" width={SLOT - 5.2} height={SLOT - 5.2} rx="2.5" fill="none" stroke="#0b0d10" strokeOpacity="0.5" strokeWidth="2.2" />
          <rect x="2.6" y="2.1" width={SLOT - 5.2} height={SLOT - 5.2} rx="2.5" fill="none" stroke="#e8c578" strokeWidth="1" />
          <g fill="none" stroke="#f3d894" strokeWidth="1.1" strokeLinecap="round" opacity="0.9">
            <path d={CORNER} transform={`matrix(-1 0 0 1 ${SLOT} -0.5)`} />
            <path d={CORNER} transform={`matrix(1 0 0 -1 0 ${SLOT - 0.5})`} />
            <path d={CORNER} transform={`matrix(-1 0 0 -1 ${SLOT} ${SLOT - 0.5})`} />
          </g>
          <ellipse cx="31" cy="36" rx="18" ry="6" fill="#000" opacity="0.34" />
          <IndustryCutout industry={tile.industry} x={11.5} y={2.5} size={39} />
          {numeral}
          <Hex x={14.5} y={43} r={11.5}>
            <text y="4.7" fontSize="13.5" fontWeight="700" textAnchor="middle" fill="#fff">{def.vp}</text>
          </Hex>
          {Array.from({ length: def.linkIcons }, (_, i) => (
            <Hex key={i} x={SLOT - 11.5 - i * 14.5} y={45.5} r={8}>
              <path d="M-3.4 0h6.8" stroke="#dfe9ff" strokeWidth="1.7" />
              <circle cx="-3.4" r="2" fill="#dfe9ff" /><circle cx="3.4" r="2" fill="#dfe9ff" />
            </Hex>
          ))}
          <rect className="tile-shimmer" width={SLOT} height={SLOT} rx="4" fill="#ffd778" pointerEvents="none" />
        </>
      ) : (
        <>
          <rect x="3.6" y="3.1" width={SLOT - 7.2} height={SLOT - 7.2} rx="2" fill="#111418" stroke="#0b0d10" strokeWidth="1.4" />
          <path d={`M4.3 26H${SLOT - 4.3}V${SLOT - 6.1}q0 1.3-1.3 1.3H5.6q-1.3 0-1.3-1.3z`} fill={paint} />
          <path d={`M4.3 26H${SLOT - 4.3}V${SLOT - 6.1}q0 1.3-1.3 1.3H5.6q-1.3 0-1.3-1.3z`} fill="url(#tile-band)" />
          <ellipse cx={SLOT / 2} cy="43" rx="19" ry="5.5" fill="#000" opacity="0.3" />
          <IndustryCutout industry={tile.industry} x={5.5} y={2.5} size={47} />
          {numeral}
          {mineral && Array.from({ length: tile.resources }, (_, i) => {
            const size = tile.resources > 3 ? 12.5 : 14;
            const row = Math.floor(i / perRow);
            return <TileCube key={i} kind={mineral} size={size} x={(SLOT - perRow * (size + 1.2)) / 2 + 0.6 + (i % perRow) * (size + 1.2)} y={tile.resources > 3 ? 27.5 + row * 13 : 38.5} />;
          })}
          {tile.industry === 'brewery' && Array.from({ length: tile.resources }, (_, i) => (
            <Barrel key={i} size={17} x={(SLOT - tile.resources * 19) / 2 + 1 + i * 19} y={31.5} />
          ))}
        </>
      )}
      <path d={`M1.8 ${SLOT - 7}V5q0-3.7 3.7-3.7H${SLOT - 6}`} fill="none" stroke="#fff" strokeOpacity="0.6" strokeWidth="1.3" strokeLinecap="round" />
      <path d={`M${SLOT - 1.6} 6V${SLOT - 6}q0 3.7-3.7 3.7H6`} fill="none" stroke="#000" strokeOpacity="0.4" strokeWidth="1.3" strokeLinecap="round" />
    </g>
  );
}

/** Everything on the map that belongs to a place, found once per state instead of once per slot. */
interface BoardIndex {
  tiles: ReadonlyMap<string, BoardTile>;
  players: ReadonlyMap<string, BrassPlayer>;
  links: ReadonlyMap<string, BrassState['links'][number]>;
  /** Keyed by `locationId:slotIndex`. */
  merchants: ReadonlyMap<string, MerchantSpace>;
}
const indexBoard = (state: BrassState): BoardIndex => ({
  tiles: new Map(state.boardTiles.map((tile) => [tile.id, tile])),
  players: new Map(state.players.map((player) => [player.id, player])),
  links: new Map(state.links.map((link) => [link.id, link])),
  merchants: new Map(state.merchants.map((space) => [`${space.locationId}:${space.slotIndex}`, space])),
});

interface LocationProps extends Pick<BoardProps, 'marks' | 'onSlot' | 'onHover'> {
  board: BoardIndex;
  location: typeof BUILD_LOCATIONS[number];
  locale: Locale;
}
function City({ location, board, marks, onSlot, onHover, locale }: LocationProps) {
  const t = useT();
  const id = location.id as BuildLocationId;
  const box = BOXES[id];
  const first = slotOffset(id, 0, location.slots.length);
  const color = 'region' in location ? REGION_COLORS[location.region] : '#4b4a22';
  return (
    <g transform={`translate(${box.x} ${box.y})`} data-testid={`city-${id}`}>
      <g transform={`translate(0 ${box.height - RIBBON})`}><Ribbon id={id} width={box.width} color={color} locale={locale} /></g>
      <rect x={first.x - 3} y="-2" width={box.width - first.x * 2 + 6} height={box.height - RIBBON + 4} rx="5" fill="#000" opacity="0.5" />
      {location.slots.map((industries, index) => {
        const slotId = `${id}:${index}`;
        const tile = board.tiles.get(slotId);
        const owner = tile && board.players.get(tile.ownerId);
        const mark = marks.slots.get(slotId);
        const at = slotOffset(id, index, location.slots.length);
        const contents = tile && owner
          ? `${owner.displayName} ${tileName(tile.industry, tile.level, locale)}${tile.flipped ? ` ${t('board.flipped')}` : ''}`
          : industries.map((i) => industryName(i, locale)).join(' / ');
        const label = `${locationName(id, locale)}: ${contents}`;
        const describe = (): Omit<SteamHoverInfo, 'x' | 'y'> => {
          if (!tile || !owner) return { title: locationName(id, locale), subtitle: contents, lines: [hoverText('site', locale)] };
          const stock = tile.industry === 'brewery' ? 'res.beer' : tile.industry === 'coal' ? 'res.coal' : tile.industry === 'iron' ? 'res.iron' : null;
          return {
            title: tileName(tile.industry, tile.level, locale),
            subtitle: locationName(id, locale),
            lines: [
              hoverText('owner', locale, owner.displayName),
              ...(stock && !tile.flipped ? [`${t(stock)}: ${t('res.left', { n: tile.resources })}`] : []),
              hoverText(tile.flipped ? 'flipped' : 'unflipped', locale),
            ],
          };
        };
        return (
          <g
            key={index}
            transform={`translate(${at.x} ${at.y})`}
            data-testid={`slot-${id}-${index}`}
            data-mark={shownMark(mark)}
            data-tile={tile && `${tile.industry}-${tile.level}`}
            data-flipped={tile?.flipped}
            {...named(onHover, mark, label)}
            {...buttonProps(mark, label, () => onSlot(slotId))}
            {...hoverTarget(onHover, describe)}
          >
            <Tooltip onHover={onHover}>{label}</Tooltip>
            {tile && owner
              ? <PlacedTile key={`${tile.industry}${tile.level}${tile.ownerId}`} tile={tile} color={owner.color} />
              : <Socket industries={industries} />}
            {mark && isLit(mark) && (
              <g className={isGlowing(mark) ? 'gaslight' : ''} fill="none">
                <rect x="-4" y="-4" width={SLOT + 8} height={SLOT + 8} rx="8" stroke={haloColor(mark)} strokeOpacity="0.45" strokeWidth="6.5" />
                <rect x="-1" y="-1" width={SLOT + 2} height={SLOT + 2} rx="5" stroke="#04210f" strokeOpacity="0.7" strokeWidth="5.5" />
              </g>
            )}
            {mark && (
              <rect opacity={isLit(mark) ? undefined : 0} className={`focus-ring ${isGlowing(mark) ? 'gaslight' : ''}`} x="-1" y="-1" width={SLOT + 2} height={SLOT + 2} rx="5" fill="none" stroke={markColor(mark)} strokeWidth="3.5" />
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

/** The bonus as it is struck on the merchant's plate: a hexagon, an arrow, a bulb or a coin, and its amount. */
function BonusIcon({ bonus }: { bonus: MerchantBonus }) {
  const amount = (y: number, fill: string) => bonus.type !== 'develop' && (
    <text y={y} textAnchor="middle" fontSize="14" fontWeight="700" fill={fill}>{bonus.amount}</text>
  );
  switch (bonus.type) {
    case 'vp': return (
      <>
        <path d="M0-14 12.2-7V7L0 14-12.2 7V-7z" fill="#d9b66c" stroke="#120c06" strokeWidth="1.2" />
        <path d="M0-11.4 9.9-5.7V5.7L0 11.4-9.9 5.7V-5.7z" fill="#273f80" />
        <path d="M0-11.4 9.9-5.7 0 0-9.9-5.7z" fill="#fff" opacity="0.14" />
        {amount(5, '#fff8e6')}
      </>
    );
    case 'income': return (
      <>
        <path d="M-9 6v5c0 2 4 3.5 9 3.5s9-1.5 9-3.5V6z" fill="#c48d2e" stroke="#2f1c08" strokeWidth="1" />
        <ellipse cy="6.5" rx="9" ry="3.5" fill="#f2cd70" stroke="#2f1c08" strokeWidth="0.8" />
        <path d="M0-14.5 13.5-1.5H8V8.5H-8V-1.5h-5.5z" fill="#fffaf0" stroke="#2f1c08" strokeWidth="1.2" strokeLinejoin="round" />
        {amount(5.5, '#22150a')}
      </>
    );
    case 'develop': return (
      <>
        <circle cy="-2.5" r="15" fill="#ffd84a" opacity="0.22" /><circle cy="-2.5" r="12" fill="#ffd84a" opacity="0.3" />
        <path d="M0-13a9.5 9.5 0 0 0-5.5 17.2V7h11V4.2A9.5 9.5 0 0 0 0-13z" fill="#ffe14d" stroke="#5e4012" strokeWidth="1.2" strokeLinejoin="round" />
        <path d="M-2.5 6V1L-4.5-2.5M2.5 6V1L4.5-2.5M-4.5-9.2q2-1.8 4.5-1.8" fill="none" stroke="#fff8c9" strokeWidth="1.3" strokeLinecap="round" />
        <path d="M-4.5 7h9v5.5h-2l-1 1.7h-3l-1-1.7h-2z" fill="#c9bfae" stroke="#2b2118" strokeWidth="1" /><path d="M-4.5 9.7h9" stroke="#2b2118" strokeWidth="0.9" />
      </>
    );
    case 'money': return (
      <>
        <circle r="13.5" fill="#d5a546" stroke="#2f1c08" strokeWidth="1.2" />
        <circle r="10.5" fill="none" stroke="#8f6420" strokeWidth="1.2" />
        <path d="M-10-3.5A10.5 10.5 0 0 1 3-10.3" fill="none" stroke="#fff1bd" strokeWidth="1.5" strokeLinecap="round" />
        {amount(5, '#2f1c08')}
      </>
    );
  }
}

const PITCH = 64;
const GOODS = ['cotton', 'manufacturer', 'pottery'] as const;

/** What a merchant buys, painted inside a brass-bound shield. */
function MerchantShield({ type }: { type: MerchantType | undefined }) {
  if (!type) {
    return (
      <>
        <path d={SHIELD} fill="#0b0d10" fillOpacity="0.55" stroke="#0b0d10" strokeWidth="3.5" />
        <path d={SHIELD} fill="none" stroke="var(--brass)" strokeWidth="1.6" strokeDasharray="5 4" />
      </>
    );
  }
  return (
    <>
      <path d={SHIELD} fill="#000" opacity="0.5" transform="translate(0 3.5)" stroke="#000" strokeWidth="2" />
      <path d={SHIELD} fill={type === 'blank' ? 'url(#pewter)' : 'url(#umber)'} stroke="#0b0d10" strokeWidth="3.6" />
      <path d={SHIELD} fill="none" stroke="url(#burnished)" strokeWidth="2" />
      <g clipPath="url(#shield-window)">
        <path d={SHIELD_WINDOW} fill="#2c3339" />
        {type === 'blank' ? <MerchantHandshakeArt x={-1} y={0} size={48} />
          : type === 'any' ? (
            <>
              <IndustryArt industry={GOODS[0]} x={3.5} y={4} size={20} />
              <IndustryArt industry={GOODS[1]} x={22.5} y={4} size={20} />
              <IndustryArt industry={GOODS[2]} x={11.5} y={23} size={23} />
              <path d="M23 4v19.5M4 23.5h38" stroke="#0b0d10" strokeWidth="2.4" /><path d="M23 4v19.5M4 23.5h38" stroke="#d8b46a" strokeWidth="0.9" />
            </>
          ) : <IndustryArt industry={type} x={2} y={3} size={42} />}
      </g>
      <path d={SHIELD_WINDOW} fill="none" stroke="#0b0d10" strokeWidth="2.4" />
      <path d={SHIELD_WINDOW} fill="none" stroke="#f0d595" strokeWidth="1" />
    </>
  );
}

/** A trading post: arched nameplate, one shield per merchant, and the beer bonus struck in brass. */
function Merchant({ location, board, marks, onMerchant, onHover, locale }: {
  location: typeof MERCHANT_LOCATIONS[number]; board: BoardIndex; locale: Locale;
} & Pick<BoardProps, 'marks' | 'onMerchant' | 'onHover'>) {
  const t = useT();
  const box = BOXES[location.id];
  const left = (MERCHANT_WIDTH - (location.slotCount - 1) * PITCH - 60) / 2;
  const center = MERCHANT_WIDTH / 2;
  const bonus = bonusText(location.bonus, t);
  const plate = 'M2 34V12q0-5 5-5h27Q48 7 54 2.5q14-7 28 0Q88 7 102 7h27q5 0 5 5v22z';
  return (
    <g transform={`translate(${box.x} ${box.y})`} data-testid={`merchant-city-${location.id}`}>
      {Array.from({ length: location.slotCount }, (_, i) => {
        const space = board.merchants.get(`${location.id}:${i}`);
        const mark = space && marks.merchants.get(space.id);
        const goods = !space ? t('board.noMerchant')
          : space.type === 'any' ? t('board.anyGoods')
          : space.type === 'blank' ? t('board.blank')
          : industryName(space.type, locale);
        const label = `${locationName(location.id, locale)}: ${goods}${space ? `, ${t('board.beer', { n: space.beer })}` : ''}`;
        const describe = () => ({
          title: locationName(location.id, locale),
          subtitle: goods,
          lines: [...(space ? [`${t('res.merchantBeer')}: ${t('res.left', { n: space.beer })}`] : []), `${t('board.bonus')}: ${bonus}`],
        });
        return (
          <g
            key={i}
            transform={`translate(${left + i * PITCH} 37)`}
            data-testid={`merchant-${location.id}-${i}`}
            data-type={space?.type}
            data-beer={space?.beer}
            data-mark={shownMark(mark)}
            {...named(onHover, mark, label)}
            {...buttonProps(mark, label, () => onMerchant(space!.id))}
            {...hoverTarget(onHover, describe)}
          >
            <Tooltip onHover={onHover}>{label}</Tooltip>
            <MerchantShield type={space?.type} />
            {space && space.type !== 'blank' && (space.beer > 0
              ? <g className="token"><Barrel size={18} x={43} y={16} /></g>
              : <ellipse cx="53" cy="35" rx="6" ry="3" fill="#0b0d10" fillOpacity="0.5" stroke="var(--brass)" strokeWidth="1" strokeDasharray="2.5 2" />)}
            {mark && <path className="gaslight" d={SHIELD} transform="translate(-4.6 -5) scale(1.2)" fill="none" stroke={haloColor(mark)} strokeOpacity="0.42" strokeWidth="6" />}
            {mark && <path className="focus-ring gaslight" d={SHIELD} transform="translate(-2.5 -2.7) scale(1.109)" fill="none" stroke={markColor(mark)} strokeWidth="3.5" />}
          </g>
        );
      })}
      <path d={plate} transform="translate(0 2.5)" fill="#000" opacity="0.5" />
      <path d={plate} fill="url(#wrought)" stroke="#0b0d10" strokeWidth="3.6" />
      <path d={plate} fill="none" stroke="url(#burnished)" strokeWidth="1.8" />
      <path d="M5.5 31V13q0-2.5 2.5-2.5h27Q50 10.5 56 6q12-6 24 0 6 4.5 21 4.5h27q2.5 0 2.5 2.5v18z" fill="none" stroke="#d8b46a" strokeWidth="0.7" opacity="0.8" />
      <g textAnchor="middle" fill="#fdf3d8" fontFamily={DISPLAY} fontWeight="700">
        <PlaceName text={placeName(location.id, locale)} locale={locale} x={center} middle={locale === 'ko' ? 20.6 : 19.4} width={130}
          size={locale === 'ko' ? 19 : 16} farSize={locale === 'ko' ? 21 : 19} />
      </g>
      {/* Market access and link points flank the bonus, leaving the nameplate to the name. */}
      {[-6, 114].map((x) => <rect key={x} x={x} y="88.5" width="28" height="19" rx="4" fill="url(#wrought)" stroke="#d8b46a" strokeWidth="1.2" />)}
      <path aria-hidden d="M0 95h15m-3.3-3 3.3 3-3.3 3M16 101H1m3.3-3L1 101l3.3 3" fill="none" stroke="#f0d595" strokeWidth="1.6" strokeLinejoin="round" />
      <Pips count={location.linkIcons} x={128 - (location.linkIcons - 1) * 5.5} y={98} r={4.8} />
      <g transform={`translate(${center} 100)`} role="img" aria-label={`${t('board.bonus')}: ${bonus}`}
        data-testid={`merchant-bonus-${location.id}`} data-bonus={location.bonus.type}
        {...hoverTarget(onHover, () => ({ title: locationName(location.id, locale), subtitle: `${t('board.bonus')}: ${bonus}` }))}>
        <Tooltip onHover={onHover}>{`${t('board.bonus')}: ${bonus}`}</Tooltip>
        <rect x="-19" y="-16.5" width="38" height="33" rx="6" fill="url(#wrought)" stroke="#0b0d10" strokeWidth="3" />
        <rect x="-19" y="-16.5" width="38" height="33" rx="6" fill="none" stroke="#d8b46a" strokeWidth="1.2" />
        <BonusIcon bonus={location.bonus} />
      </g>
    </g>
  );
}

const CAPSULE = { width: 68, height: 34 };
const pill = (inset: number) => ({
  x: -CAPSULE.width / 2 + inset, y: -CAPSULE.height / 2 + inset, width: CAPSULE.width - inset * 2, height: CAPSULE.height - inset * 2, rx: CAPSULE.height / 2 - inset,
});
/** A bevelled oval in its owner's color, framing a laden narrowboat or a locomotive in a dark well. */
function LinkToken({ era, color }: { era: BrassState['era']; color: string }) {
  const Art = era === 'canal' ? CanalBargeArt : SteamLocoArt;
  return (
    <>
      <rect {...pill(-1)} transform="translate(1 4)" fill="#000" opacity="0.45" />
      <rect {...pill(0.8)} fill={playerColor(color)} stroke="#0a0c0e" strokeWidth="2" />
      <rect {...pill(1.8)} fill="url(#token-bevel)" />
      <rect {...pill(7.4)} fill="url(#token-well)" stroke="#0a0c0e" strokeWidth="2.4" />
      <rect {...pill(6.9)} fill="none" stroke="#e8c578" strokeWidth="0.9" />
      <Art width={55} height={21} />
    </>
  );
}

/** The two rails of a track: its center line, moved aside to either hand. */
const GAUGE = 2.7;
function railsOf(center: string): string {
  return center.split('M').filter(Boolean).flatMap((run) => {
    const points = run.split('L').map((p) => p.split(' ').map(Number) as [number, number]);
    return [GAUGE, -GAUGE].map((aside) => points.map(([x, y], i) => {
      const [ax, ay] = points[Math.max(0, i - 1)]!;
      const [bx, by] = points[Math.min(points.length - 1, i + 1)]!;
      const length = Math.hypot(bx - ax, by - ay) || 1;
      return `${i ? 'L' : 'M'}${(x - ((by - ay) / length) * aside).toFixed(1)} ${(y + ((bx - ax) / length) * aside).toFixed(1)}`;
    }).join(''));
  }).join('');
}
const ROUTES = LINK_SHAPES.map((shape) => {
  const lines = shape.branch ? `${shape.path}${shape.branch}` : shape.path;
  return { lines, rails: railsOf(lines) };
});
/*
 * Routes are drawn live, for they change with the era and the draft. Dashes are what they cost, so each
 * pattern is as coarse as it can be.
 */
/** A cut between dressed stone quays, with the light lying along the middle of the water. */
const Canal = ({ lines }: { lines: string }) => (
  <>
    <path d={lines} stroke="#0b0e11" strokeOpacity="0.62" strokeWidth="18" />
    <path d={lines} stroke="#3e3a34" strokeWidth="15.5" />
    <path d={lines} stroke="#8b826e" strokeWidth="13.5" />
    <path d={lines} stroke="#4d483f" strokeWidth="13.5" strokeDasharray="1.1 7.4" />
    <path d={lines} stroke="#12202b" strokeWidth="9.6" />
    <path d={lines} stroke="#32617e" strokeWidth="7.6" />
    <path d={lines} stroke="#b9dcec" strokeWidth="1.3" strokeDasharray="15 9" />
  </>
);
/** Twin steel rails on timber sleepers in a bed of gravel. */
const Railway = ({ lines, rails }: { lines: string; rails: string }) => (
  <>
    <path d={lines} stroke="#0b0e11" strokeOpacity="0.62" strokeWidth="17" />
    <path d={lines} stroke="#4c4740" strokeWidth="14.5" />
    <path d={lines} stroke="#6b6458" strokeWidth="12.5" />
    <path d={lines} stroke="#35230f" strokeWidth="11.4" strokeDasharray="3.2 4.3" />
    <path d={lines} stroke="#86623e" strokeWidth="10.2" strokeDasharray="1.9 5.6" strokeDashoffset="-0.6" />
    <path d={rails} stroke="#0b0e11" strokeWidth="2.6" />
    <path d={rails} stroke="#c9d1d8" strokeWidth="1.2" />
  </>
);

function Links({ era, board, marks, onLink, onHover, locale }: Pick<BoardProps, 'marks' | 'onLink' | 'onHover'> & {
  era: BrassState['era']; board: BoardIndex; locale: Locale;
}) {
  const t = useT();
  return (
    <>
      {LINK_SHAPES.map((shape, i) => {
        const link = LINKS[i]!;
        const placed = board.links.get(shape.id);
        const owner = placed && board.players.get(placed.ownerId);
        const mark = marks.links.get(shape.id);
        const usable = link.era === 'both' || link.era === era;
        const rail = link.era === 'rail' || (link.era === 'both' && era === 'rail');
        const { lines, rails } = ROUTES[i]!;
        const label = `${linkName(shape.id, locale)}${owner ? `: ${owner.displayName}` : ''}`;
        const describe = () => ({
          title: hoverText(rail ? 'rail' : 'canal', locale),
          subtitle: linkName(shape.id, locale),
          lines: [owner ? hoverText('owner', locale, owner.displayName)
            : usable ? hoverText('unowned', locale)
            : hoverText(link.era === 'rail' ? 'railOnly' : 'canalOnly', locale)],
        });
        return (
          <g
            key={shape.id}
            data-testid={`link-${shape.id}`}
            data-mark={shownMark(mark)}
            data-owner={placed?.ownerId}
            fill="none"
            {...named(onHover, mark, label)}
            {...buttonProps(mark, label, () => onLink(shape.id))}
            {...hoverTarget(onHover, describe)}
          >
            <Tooltip onHover={onHover}>{label}</Tooltip>
            <g opacity={usable || placed ? 1 : 0.42}>
              {rail ? <Railway lines={lines} rails={rails} /> : <Canal lines={lines} />}
            </g>
            {mark && isLit(mark) && <path className={isGlowing(mark) ? 'gaslight' : ''} d={lines} stroke={haloColor(mark)} strokeOpacity={mark === 'selected' ? 0.9 : 0.55} strokeWidth={mark === 'selected' ? 7 : 3.5} strokeLinecap="round" />}
            {owner && (
              <g transform={`translate(${shape.mid.x} ${shape.mid.y}) rotate(${shape.angle})`}>
                <g className="token"><LinkToken era={era} color={owner.color} /></g>
              </g>
            )}
            {/* An empty capsule where the barge or engine will go. */}
            {mark && (
              <g transform={`translate(${shape.mid.x} ${shape.mid.y}) rotate(${shape.angle})`} className={isLit(mark) ? undefined : 'quiet-capsule'}>
                {isLit(mark) && (
                  <g className={isGlowing(mark) ? 'gaslight' : ''}>
                    <rect {...pill(-3)} stroke={haloColor(mark)} strokeOpacity="0.45" strokeWidth="6.5" />
                    <rect {...pill(0)} stroke="#04210f" strokeOpacity="0.7" strokeWidth="5.5" />
                  </g>
                )}
                <rect className="focus-ring" {...pill(0)}
                  fill={mark === 'selected' ? '#e9a93c' : LEGAL.halo} fillOpacity={mark === 'selected' ? 0.6 : 0.16} stroke={markColor(mark)} strokeWidth="3.5" />
              </g>
            )}
            {mark && <path d={lines} stroke="transparent" strokeWidth="30" pointerEvents="stroke" />}
          </g>
        );
      })}
    </>
  );
}

type LayerProps = BoardProps & { board: BoardIndex };

/** The map and its routes. Both layers are memoized apart from the camera and the network overlay between them. */
const Ground = memo(function Ground({ era, board, marks, onLink, onHover }: { era: BrassState['era'] } & Pick<LayerProps, 'board' | 'marks' | 'onLink' | 'onHover'>) {
  const locale = useLocale();
  return (
    <>
      <BoardDefs />
      <Terrain />
      <Links era={era} board={board} marks={marks} onLink={onLink} onHover={onHover} locale={locale} />
    </>
  );
});
const Places = memo(function Places({ board, marks, onSlot, onMerchant, onHover }: Pick<LayerProps, 'board' | 'marks' | 'onSlot' | 'onMerchant' | 'onHover'>) {
  const locale = useLocale();
  return (
    <>
      {BUILD_LOCATIONS.map((location) => (
        <City key={location.id} location={location} board={board} marks={marks} onSlot={onSlot} onHover={onHover} locale={locale} />
      ))}
      {MERCHANT_LOCATIONS.map((location) => (
        <Merchant key={location.id} location={location} board={board} marks={marks} onMerchant={onMerchant} onHover={onHover} locale={locale} />
      ))}
    </>
  );
});

const INITIAL_FRAME = {
  width: MAP_WIDTH, height: MAP_HEIGHT, scale: 1, overview: { ...MAP_CENTER, k: 1 },
};

/** The viewport determines cover. Only the overview uses the unobscured area between HUD controls. */
function useBoardFrame(fullBleed: boolean, svg: RefObject<SVGSVGElement | null>) {
  const safeArea = useRef<HTMLDivElement>(null);
  const [frame, setFrame] = useState(INITIAL_FRAME);
  useLayoutEffect(() => {
    const board = svg.current!;
    const area = safeArea.current!;
    const measure = () => {
      const { clientWidth: w, clientHeight: h } = board;
      const fit = Math.min(area.clientWidth / MAP_WIDTH, area.clientHeight / MAP_HEIGHT);
      if (!w || !h || !fit) return;
      const scale = fullBleed ? Math.max(w / MAP_WIDTH, h / MAP_HEIGHT) * 0.96 : fit;
      setFrame({
        width: w / scale, height: h / scale, scale,
        overview: {
          x: MAP_WIDTH / 2 + ((w - area.clientWidth) / 2 - area.offsetLeft) / fit,
          y: MAP_HEIGHT / 2 + ((h - area.clientHeight) / 2 - area.offsetTop) / fit,
          k: fit / scale,
        },
      });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(board);
    observer.observe(area);
    return () => observer.disconnect();
  }, [fullBleed, svg]);
  return { safeArea, frame };
}

/** Both overlays and the exposed SVG screen matrix use the map's original coordinates. */
export function BoardSvg({
  fullBleed = false, svgRef, cameraRef, networkOverlay, overlay, extraOverlay, state, marks, onSlot, onLink, onMerchant, onHover,
}: BoardProps) {
  const t = useT();
  const svg = useRef<SVGSVGElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const board = useMemo(() => indexBoard(state), [state]);
  const { safeArea, frame } = useBoardFrame(fullBleed, svg);
  const { view, isOverview, handlers, camera } = usePanZoom(svg, stage, frame.overview, frame.scale);
  useImperativeHandle(svgRef, () => svg.current!, [svg]);
  useImperativeHandle(cameraRef, () => camera);
  const width = frame.width / view.k;
  const height = frame.height / view.k;
  const far = isOverview && frame.scale * view.k < FAR_BELOW;
  return (
    <div className="relative h-full min-h-0 w-full overflow-hidden">
      <div ref={safeArea} aria-hidden className="board-safe pointer-events-none absolute inset-0" />
      {/* The camera slides the whole drawing inside this box, which keeps receiving the pointer. */}
      <div ref={stage} className="h-full w-full cursor-grab touch-none active:cursor-grabbing" {...handlers}>
        <svg
          ref={svg}
          viewBox={`${view.x - width / 2} ${view.y - height / 2} ${width} ${height}`}
          className={`board-svg block h-full w-full touch-none select-none ${far ? 'board-far' : ''}`}
          role="group"
          tabIndex={0}
          aria-label={t('board.label')}
          aria-keyshortcuts="+ - 0 Home ArrowLeft ArrowRight ArrowUp ArrowDown"
          data-testid="svg-board"
          data-overview={isOverview}
        >
          {/* Keep local transforms below the common FX coordinate space. */}
          <g>
            <Ground era={state.era} board={board} marks={marks} onLink={onLink} onHover={onHover} />
            {networkOverlay && <g pointerEvents="none">{networkOverlay}</g>}
            <Places board={board} marks={marks} onSlot={onSlot} onMerchant={onMerchant} onHover={onHover} />
            {overlay}
            {extraOverlay}
          </g>
        </svg>
      </div>
    </div>
  );
}
