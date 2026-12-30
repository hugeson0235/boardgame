import { memo, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode, type RefObject } from 'react';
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
} from '@boardgame/game-brass-birmingham';
import {
  bilingualLocation, industryName, linkName, locationName, roman, tileName, useLocale, useT, type Locale,
} from '../../i18n';
import { REGION_COLORS, playerColor } from '../../lib/colors';
import {
  BOXES, CAPSULE, LINK_SHAPES, MAP_CENTER, MAP_EXTENT, MAP_HEIGHT, MAP_WIDTH, MERCHANT_PITCH, MERCHANT_SCALE, RIBBON, SLOT, TAIL, slotOffset,
  tokenTransform,
} from './geometry';
import { Barrel, Cube } from './icons';
import { CanalBargeArt, IndustryArt, IndustryCutout, MerchantHandshakeArt, SteamLocoArt } from './IndustryArt';
import { hoverTarget, hoverText, type HoverText, type OnHover } from './SteamHoverCard';
import { FACE, Socket, SocketDefs } from './SocketArt';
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

const DISPLAY = 'var(--font-display)';
const NAME_INK = '#eadfc9';

const isLit = (mark: Mark) => mark !== 'edit' && mark !== 'quiet';
const isGlowing = (mark: Mark) => mark !== 'selected' && isLit(mark);
/** What the page reports as marked. A quiet place is reported as nothing at all. */
const shownMark = (mark: Mark | undefined) => (mark === 'quiet' ? undefined : mark);
/** Emerald for what can be chosen, warm ivory for what has been. The glow is a second, wider stroke that never moves. */
export const LEGAL = { ring: '#58ff8a', halo: '#3ce86c' };
const markColor = (mark: Mark) => (mark === 'demolish' ? 'var(--rust)' : mark === 'selected' ? '#ecd39a' : LEGAL.ring);
const haloColor = (mark: Mark) => (mark === 'demolish' ? 'var(--rust)' : mark === 'selected' ? '#c99a4c' : LEGAL.halo);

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
      if (!event.repeat) onActivate();
    },
  };
}

/**
 * Where the keyboard is, drawn dark under light so that it reads on any ground. It comes last inside its
 * button, and is no part of the marks of the game, which the pointer sees as well.
 */
const KeyboardRing = ({ d, transform }: { d: string; transform?: string }) => (
  <g className="kbd-ring" transform={transform} aria-hidden>
    <path d={d} stroke="#15100c" strokeWidth="5" />
    <path d={d} stroke="#ffe4a6" strokeWidth="2.5" />
  </g>
);
/** Four corners around a site, which leave its edge to the game's own marks. */
const SLOT_CORNERS = (() => {
  const [near, far, bend, arm] = [-6, SLOT + 6, 9, 8];
  return [
    `M${near} ${near + bend + arm}v${-arm}q0 ${-bend} ${bend} ${-bend}h${arm}`,
    `M${far - bend - arm} ${near}h${arm}q${bend} 0 ${bend} ${bend}v${arm}`,
    `M${far} ${far - bend - arm}v${arm}q0 ${bend} ${-bend} ${bend}h${-arm}`,
    `M${near + bend + arm} ${far}h${-arm}q${-bend} 0 ${-bend} ${-bend}v${-arm}`,
  ].join('');
})();

/** Names a place: with the browser's tooltip, or for assistive technology alone once hover cards take its part. */
const Tooltip = ({ onHover, children }: { onHover: OnHover | undefined; children: string }) => (onHover ? null : <title>{children}</title>);
const named = (onHover: OnHover | undefined, mark: Mark | undefined, label: string) =>
  (onHover && !mark ? { role: 'img', 'aria-label': label } : {});

/** Hangul is square and Latin about half as wide; long names shrink to stay inside their ribbon. */
const fit = (text: string, width: number, max: number) =>
  Math.min(max, (width - 12) / [...text].reduce((sum, c) => sum + (/[가-힣]/.test(c) ? 0.95 : c === ' ' ? 0.28 : 0.53), 0));

/** One line, centered by eye: a third of its size lies above the middle for capitals, a little more for the taller Hangul. */
function PlaceName({ text, locale, x, middle, width, size, ink = NAME_INK }: {
  text: string; locale: Locale; x: number; middle: number; width: number; size: number; ink?: string;
}) {
  const fontSize = fit(text, width, size);
  return <text className="place-name" data-ink={ink === NAME_INK ? 'light' : 'dark'} textAnchor="middle" fill={ink} fontFamily="var(--steam-serif)" fontWeight={locale === 'ko' ? 600 : 500} x={x} y={middle + fontSize * (locale === 'ko' ? 0.34 : 0.33)} fontSize={fontSize}>{text}</text>;
}
/** Quiet enough to leave the light to the works. Hangul fills its square, so the same height reads larger. */
const NAME_SIZE = { ko: 12.5, en: 11.5 };

const placeName = (id: string, locale: Locale) => bilingualLocation(id, locale).primary;

/** Shared by every socket and shield, in each one's own coordinates. */
const SHIELD = 'M0 3Q0 0 3 0H43Q46 0 46 3V26Q46 50 23 50Q0 50 0 26z';
const SHIELD_WINDOW = 'M4.5 5.5Q4.5 4.5 5.5 4.5H40.5Q41.5 4.5 41.5 5.5V26Q41.5 45.5 23 45.5Q4.5 45.5 4.5 26z';
const ON_SLOT = `scale(${SLOT / FACE})`;
const BoardDefs = () => (
  <defs>
    <clipPath id="shield-window"><path d={SHIELD_WINDOW} /></clipPath>
    <linearGradient id="burnished" x2="1" y2="1">
      <stop offset="0" stopColor="#c9ae78" /><stop offset="0.35" stopColor="#8a6c3e" /><stop offset="0.65" stopColor="#5a4325" /><stop offset="1" stopColor="#a48651" />
    </linearGradient>
    <linearGradient id="emblem" x2="0" y2="1">
      <stop offset="0" stopColor="#e2cd98" /><stop offset="0.5" stopColor="#b3925a" /><stop offset="1" stopColor="#7d5f33" />
    </linearGradient>
    <linearGradient id="wrought" x2="0" y2="1">
      <stop offset="0" stopColor="#33363a" /><stop offset="1" stopColor="#131518" />
    </linearGradient>
    <linearGradient id="umber" x2="0" y2="1"><stop offset="0" stopColor="#8f7145" /><stop offset="1" stopColor="#453019" /></linearGradient>
    <linearGradient id="pewter" x2="0" y2="1"><stop offset="0" stopColor="#7c848b" /><stop offset="1" stopColor="#2f353a" /></linearGradient>
    <linearGradient id="ribbon-sheen" x2="0" y2="1">
      <stop offset="0" stopColor="#fff" stopOpacity="0.13" /><stop offset="0.4" stopColor="#fff" stopOpacity="0" /><stop offset="1" stopColor="#000" stopOpacity="0.3" />
    </linearGradient>
    <linearGradient id="tile-band" x2="0" y2="1">
      <stop offset="0" stopColor="#fff" stopOpacity="0.24" /><stop offset="0.3" stopColor="#fff" stopOpacity="0.05" /><stop offset="1" stopColor="#000" stopOpacity="0.3" />
    </linearGradient>
    {/* A flipped tile takes the light on its upper left. */}
    <radialGradient id="tile-field" cx="0.3" cy="0.24" r="0.95">
      <stop offset="0" stopColor="#fff6dc" stopOpacity="0.62" /><stop offset="0.34" stopColor="#fff" stopOpacity="0.2" /><stop offset="0.7" stopColor="#fff" stopOpacity="0" /><stop offset="1" stopColor="#000" stopOpacity="0.3" />
    </radialGradient>
    <linearGradient id="tile-back" x2="0" y2="1">
      <stop offset="0" stopColor="#3a3b3c" /><stop offset="1" stopColor="#17191b" />
    </linearGradient>
    <linearGradient id="parchment" x2="0" y2="1">
      <stop offset="0" stopColor="#ddd0b2" /><stop offset="0.5" stopColor="#c9bba1" /><stop offset="1" stopColor="#ab9a7b" />
    </linearGradient>
    <radialGradient id="token-well" r="0.62">
      <stop offset="0" stopColor="#555352" /><stop offset="0.7" stopColor="#393736" /><stop offset="1" stopColor="#262322" />
    </radialGradient>
    <linearGradient id="token-bevel" x2="0" y2="1">
      <stop offset="0" stopColor="#f6dc9e" /><stop offset="0.3" stopColor="#f6dc9e" stopOpacity="0.25" /><stop offset="0.55" stopColor="#422e1b" stopOpacity="0" /><stop offset="1" stopColor="#422e1b" />
    </linearGradient>
    <SocketDefs />
  </defs>
);

const BAND = RIBBON - 3;
/** A slender swallowtail ribbon: notched tails behind, folded under a flat band that carries the name. */
function Ribbon({ id, width, color, locale }: { id: string; width: number; color: string; locale: Locale }) {
  const outline = `M7 3.5H${-TAIL}l5 ${BAND / 2}-5 ${BAND / 2}H7z`;
  const tail = (
    <>
      <path d={outline} fill={color} stroke="#0b0d10" strokeWidth="0.9" strokeLinejoin="round" />
      <path d={outline} fill="#000" opacity="0.36" />
      <path d={`M0 ${BAND}h7v3z`} fill="#0b0d10" />
    </>
  );
  return (
    <g>
      <path d={`M${-TAIL + 3} ${BAND - 6}H${width + TAIL - 3}V${BAND + 5.5}H${-TAIL + 3}z`} fill="#000" opacity="0.24" />
      {tail}
      <g transform={`translate(${width} 0) scale(-1 1)`}>{tail}</g>
      <rect width={width} height={BAND} fill={color} stroke="#0b0d10" strokeWidth="0.9" />
      <rect width={width} height={BAND} fill="url(#ribbon-sheen)" />
      <path d={`M1 1.4h${width - 2}`} stroke="#c2a873" strokeOpacity="0.42" strokeWidth="0.6" />
      <PlaceName text={placeName(id, locale)} locale={locale} x={width / 2} middle={BAND / 2} width={width + 4} size={NAME_SIZE[locale]} />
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
    <path d={hexagon(r)} fill="none" stroke="#d2b272" strokeWidth="1.3" strokeLinejoin="round" />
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
  const long = roman(tile.level).length > 2;
  const perRow = tile.resources > 3 ? Math.ceil(tile.resources / 2) : tile.resources;
  const numeral = (
    <>
      <rect x="2.5" y="2" width={long ? 20 : 14} height="12" rx="2.2" fill="#0d1014" stroke="#a48651" strokeWidth="0.9" />
      <text x={long ? 12.5 : 9.5} y="11.4" fontSize="9.6" fontWeight="700" textAnchor="middle" fill="#f7e4b2" fontFamily={DISPLAY}>{roman(tile.level)}</text>
    </>
  );
  return (
    <g transform={ON_SLOT}><g key={String(tile.flipped)} className={tile.flipped ? 'tile-flip' : 'tile-land'}>
      <rect x="-2" y="6" width={FACE + 4} height={FACE} rx="5" fill="#000" opacity="0.5" />
      <rect y="3" width={FACE} height={FACE} rx="4" fill={paint} stroke="#0b0d10" strokeWidth="1.5" />
      <rect y="3" width={FACE} height={FACE} rx="4" fill="#000" opacity="0.5" />
      <rect y="-0.5" width={FACE} height={FACE} rx="4" fill={paint} stroke="#0b0d10" strokeWidth="1.4" />
      {tile.flipped ? (
        <>
          <rect y="-0.5" width={FACE} height={FACE} rx="4" fill="url(#tile-field)" />
          <rect x="2.6" y="2.1" width={FACE - 5.2} height={FACE - 5.2} rx="2.5" fill="none" stroke="#0b0d10" strokeOpacity="0.5" strokeWidth="2.2" />
          <rect x="2.6" y="2.1" width={FACE - 5.2} height={FACE - 5.2} rx="2.5" fill="none" stroke="#d2b272" strokeWidth="1" />
          <g fill="none" stroke="#e2c88c" strokeWidth="1.1" strokeLinecap="round" opacity="0.9">
            <path d={CORNER} transform={`matrix(-1 0 0 1 ${FACE} -0.5)`} />
            <path d={CORNER} transform={`matrix(1 0 0 -1 0 ${FACE - 0.5})`} />
            <path d={CORNER} transform={`matrix(-1 0 0 -1 ${FACE} ${FACE - 0.5})`} />
          </g>
          <path d="M5 24Q8 9 26 5.5" fill="none" stroke="#fffbe8" strokeOpacity="0.55" strokeWidth="2.2" strokeLinecap="round" />
          <ellipse cx="32" cy="37" rx="18" ry="6" fill="#000" opacity="0.26" />
          <IndustryCutout industry={tile.industry} x={12} y={2} size={41} />
          {numeral}
          <Hex x={14.5} y={43} r={11.5}>
            <text y="4.7" fontSize="13.5" fontWeight="700" textAnchor="middle" fill="#fff">{def.vp}</text>
          </Hex>
          {Array.from({ length: def.linkIcons }, (_, i) => (
            <Hex key={i} x={FACE - 11.5 - i * 14.5} y={45.5} r={8}>
              <path d="M-3.4 0h6.8" stroke="#dfe9ff" strokeWidth="1.7" />
              <circle cx="-3.4" r="2" fill="#dfe9ff" /><circle cx="3.4" r="2" fill="#dfe9ff" />
            </Hex>
          ))}
          <rect className="tile-shimmer" width={FACE} height={FACE} rx="4" fill="#ffd778" pointerEvents="none" />
        </>
      ) : (
        <>
          <rect x="3.6" y="3.1" width={FACE - 7.2} height={FACE - 7.2} rx="2" fill="url(#tile-back)" stroke="#0b0d10" strokeWidth="1.2" />
          <path d={`M4.3 22H${FACE - 4.3}V${FACE - 6.1}q0 1.3-1.3 1.3H5.6q-1.3 0-1.3-1.3z`} fill={paint} />
          <path d={`M4.3 22H${FACE - 4.3}V${FACE - 6.1}q0 1.3-1.3 1.3H5.6q-1.3 0-1.3-1.3z`} fill="url(#tile-band)" />
          <ellipse cx={FACE / 2} cy="44" rx="19" ry="5.5" fill="#000" opacity="0.22" />
          <IndustryCutout industry={tile.industry} x={5.5} y={3} size={47} />
          {numeral}
          {mineral && (
            <g className={tile.resources > 2 ? 'stock-spread' : undefined}>
              {Array.from({ length: tile.resources }, (_, i) => {
                const size = tile.resources > 3 ? 12.5 : 14;
                const row = Math.floor(i / perRow);
                return <TileCube key={i} kind={mineral} size={size} x={(FACE - perRow * (size + 1.2)) / 2 + 0.6 + (i % perRow) * (size + 1.2)} y={tile.resources > 3 ? 27.5 + row * 13 : 38.5} />;
              })}
            </g>
          )}
          {/* From afar three or more cubes are one cube and their number. A closer look, or the pointer, spreads them out. */}
          {mineral && tile.resources > 2 && (
            <g className="stock-count" aria-hidden>
              <rect x="22" y="38.5" width="31.5" height="15" rx="7.5" fill="#0d1014" fillOpacity="0.88" stroke="#a48651" strokeWidth="0.8" />
              <Cube kind={mineral} size={13} x={25} y={39.5} />
              <text x="45.5" y="50.3" fontSize="12.5" fontWeight="700" textAnchor="middle" fill="#fff3d2" fontFamily={DISPLAY}>{tile.resources}</text>
            </g>
          )}
          {tile.industry === 'brewery' && Array.from({ length: tile.resources }, (_, i) => (
            <Barrel key={i} size={17} x={(FACE - tile.resources * 19) / 2 + 1 + i * 19} y={31.5} />
          ))}
        </>
      )}
      <path d={`M1.8 ${FACE - 7}V5q0-3.7 3.7-3.7H${FACE - 6}`} fill="none" stroke="#fff8e8" strokeOpacity="0.92" strokeWidth="2" strokeLinecap="round" />
      <path d={`M${FACE - 1.6} 6V${FACE - 6}q0 3.7-3.7 3.7H6`} fill="none" stroke="#000" strokeOpacity="0.4" strokeWidth="1.3" strokeLinecap="round" />
    </g></g>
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
  return (
    <g transform={`translate(${box.x} ${box.y})`} data-testid={`city-${id}`}>
      {/* The two breweries in the country have no printed name: they are told by the card that opens under the pointer. */}
      {'region' in location && (
        <g transform={`translate(0 ${box.height - BAND})`}><Ribbon id={id} width={box.width} color={REGION_COLORS[location.region]} locale={locale} /></g>
      )}
      {location.slots.map((_, index) => {
        const at = slotOffset(id, index, location.slots.length);
        return <rect key={index} x={at.x - 2.5} y={at.y - 1.5} width={SLOT + 5} height={SLOT + 3} rx="4.5" fill="#000" opacity="0.44" />;
      })}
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
        const describe = (): HoverText => {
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
              : <g transform={ON_SLOT}><Socket industries={industries} /></g>}
            {mark && isLit(mark) && (
              <g className={isGlowing(mark) ? 'gaslight' : ''} fill="none">
                <rect x="-4" y="-4" width={SLOT + 8} height={SLOT + 8} rx="7" stroke={haloColor(mark)} strokeOpacity="0.4" strokeWidth="6" />
                <rect x="-1" y="-1" width={SLOT + 2} height={SLOT + 2} rx="4.5" stroke="#04210f" strokeOpacity="0.7" strokeWidth="4.5" />
              </g>
            )}
            {mark && (
              <rect opacity={isLit(mark) ? undefined : 0} className={`focus-ring ${isGlowing(mark) ? 'gaslight' : ''}`} x="-1" y="-1" width={SLOT + 2} height={SLOT + 2} rx="4.5" fill="none" stroke={markColor(mark)} strokeWidth="2.6" />
            )}
            {mark && <KeyboardRing d={SLOT_CORNERS} />}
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

const GOODS = ['cotton', 'manufacturer', 'pottery'] as const;

/** The nameplate of a trading post, in the units it is drawn in. */
const PLATE = 136;

/** What a merchant buys, painted inside a brass-bound shield. */
function MerchantShield({ type }: { type: MerchantType | undefined }) {
  if (!type) {
    return (
      <>
        <path d={SHIELD} fill="#131517" stroke="#08090a" strokeWidth="3.2" />
        <path d={SHIELD} fill="none" stroke="#5f574b" strokeWidth="1.4" />
        <path d={SHIELD_WINDOW} fill="#0c0d0f" stroke="#000" strokeOpacity="0.6" strokeWidth="1.6" />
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
              <path d="M23 4v19.5M4 23.5h38" stroke="#0b0d10" strokeWidth="2.4" /><path d="M23 4v19.5M4 23.5h38" stroke="#9a7f50" strokeWidth="0.9" />
            </>
          ) : <IndustryArt industry={type} x={2} y={3} size={42} />}
      </g>
      <path d={SHIELD_WINDOW} fill="none" stroke="#0b0d10" strokeWidth="2.4" />
      <path d={SHIELD_WINDOW} fill="none" stroke="#a88c5a" strokeWidth="0.9" />
    </>
  );
}

/** A trading post: arched nameplate, one shield per merchant, and the beer bonus struck in brass. */
function Merchant({ location, board, marks, onMerchant, onHover, locale }: {
  location: typeof MERCHANT_LOCATIONS[number]; board: BoardIndex; locale: Locale;
} & Pick<BoardProps, 'marks' | 'onMerchant' | 'onHover'>) {
  const t = useT();
  const box = BOXES[location.id];
  const left = (PLATE - (location.slotCount - 1) * MERCHANT_PITCH - 60) / 2;
  const center = PLATE / 2;
  const bonus = bonusText(location.bonus, t);
  const plate = 'M2 34V12q0-5 5-5h27Q48 7 54 2.5q14-7 28 0Q88 7 102 7h27q5 0 5 5v22z';
  return (
    <g transform={`translate(${box.x} ${box.y}) scale(${MERCHANT_SCALE})`} data-testid={`merchant-city-${location.id}`}>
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
            transform={`translate(${left + i * MERCHANT_PITCH} 37)`}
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
            {mark && <KeyboardRing d={SHIELD} transform="translate(-6.4 -7) scale(1.28)" />}
          </g>
        );
      })}
      <path d={plate} transform="translate(0 2.5)" fill="#000" opacity="0.5" />
      {/* Aged paper on a dark keyline, turned under once at either end. */}
      <path d={plate} fill="url(#parchment)" stroke="#1a130c" strokeWidth="2.6" />
      <path d={plate} fill="none" stroke="#8a7048" strokeWidth="0.9" />
      {[1, -1].map((side) => (
        <path key={side} d="M2 34V12q0-5 5-5h5q-3.5 2.5-3.5 7v20z" transform={side < 0 ? `translate(${PLATE} 0) scale(-1 1)` : undefined} fill="#6b5535" opacity="0.6" />
      ))}
      <PlaceName text={placeName(location.id, locale)} locale={locale} x={center} middle={locale === 'ko' ? 20.6 : 19.8} width={122}
        size={14} ink="#37271f" />
      {/* Market access and link points flank the bonus, leaving the nameplate to the name. */}
      {[-6, 114].map((x) => <rect key={x} x={x} y="88.5" width="28" height="19" rx="4" fill="url(#wrought)" stroke="#9a7f50" strokeWidth="1.2" />)}
      <path aria-hidden d="M0 95h15m-3.3-3 3.3 3-3.3 3M16 101H1m3.3-3L1 101l3.3 3" fill="none" stroke="#cbb486" strokeWidth="1.6" strokeLinejoin="round" />
      <Pips count={location.linkIcons} x={128 - (location.linkIcons - 1) * 5.5} y={98} r={4.8} />
      <g transform={`translate(${center} 100)`} role="img" aria-label={`${t('board.bonus')}: ${bonus}`}
        data-testid={`merchant-bonus-${location.id}`} data-bonus={location.bonus.type}
        {...hoverTarget(onHover, () => ({ title: locationName(location.id, locale), subtitle: `${t('board.bonus')}: ${bonus}` }))}>
        <Tooltip onHover={onHover}>{`${t('board.bonus')}: ${bonus}`}</Tooltip>
        <rect x="-19" y="-16.5" width="38" height="33" rx="6" fill="url(#wrought)" stroke="#0b0d10" strokeWidth="3" />
        <rect x="-19" y="-16.5" width="38" height="33" rx="6" fill="none" stroke="#9a7f50" strokeWidth="1.2" />
        <BonusIcon bonus={location.bonus} />
      </g>
    </g>
  );
}

const pill = (inset: number) => ({
  x: -CAPSULE.width / 2 + inset, y: -CAPSULE.height / 2 + inset, width: CAPSULE.width - inset * 2, height: CAPSULE.height - inset * 2, rx: CAPSULE.height / 2 - inset,
});
/** The same capsule as an outline, a little outside the token. */
const CAPSULE_RING = (() => {
  const { x, y, width, height, rx } = pill(-3);
  return `M${x + rx} ${y}h${width - rx * 2}a${rx} ${rx} 0 0 1 0 ${height}h${rx * 2 - width}a${rx} ${rx} 0 0 1 0 ${-height}z`;
})();
/** A bevelled oval in its owner's color, around a laden narrowboat or a locomotive. One dark line sets it off from the land. */
function LinkToken({ era, color }: { era: BrassState['era']; color: string }) {
  const Art = era === 'canal' ? CanalBargeArt : SteamLocoArt;
  return (
    <>
      <rect {...pill(-0.5)} transform="translate(0.8 3)" fill="#000" opacity="0.42" />
      <rect {...pill(0.6)} fill={playerColor(color)} stroke="#17110b" strokeWidth="1.2" />
      <rect {...pill(1.9)} fill="none" stroke="url(#token-bevel)" strokeWidth="1.5" />
      <rect {...pill(6.4)} fill="url(#token-well)" stroke="#2a1c10" strokeWidth="0.9" />
      <Art width={49} height={18.5} />
    </>
  );
}

/** The two rails of a track: its center line, moved aside to either hand. */
const GAUGE = 2.8;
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
/** A dark cut between weathered stone banks, and here and there a glint on the water. */
const Canal = ({ lines }: { lines: string }) => (
  <>
    <path d={lines} stroke="#07090b" strokeOpacity="0.4" strokeWidth="16" />
    <path d={lines} stroke="var(--canal-edge)" strokeWidth="14" />
    <path d={lines} stroke="var(--canal-bank)" strokeWidth="12" />
    <path d={lines} stroke="#151d21" strokeWidth="8.4" />
    <path d={lines} stroke="var(--canal-water)" strokeWidth="6.8" />
    <path d={lines} stroke="var(--canal-sheen)" strokeOpacity="0.45" strokeWidth="1.3" strokeDasharray="11 17 4 23" />
  </>
);
/** Bright steel on smoked ballast. */
const Railway = ({ lines, rails }: { lines: string; rails: string }) => (
  <>
    <path d={lines} stroke="#07090b" strokeOpacity="0.4" strokeWidth="16" />
    <path d={lines} stroke="var(--rail-edge)" strokeWidth="14" />
    <path d={lines} stroke="var(--rail-bed)" strokeWidth="12" />
    <path d={lines} stroke="var(--rail-tie)" strokeWidth="9.8" strokeDasharray="2.3 4.2" />
    <path d={rails} stroke="#14120f" strokeWidth="2.8" />
    <path d={rails} stroke="var(--rail-steel)" strokeWidth="1.6" />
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
            <g opacity={usable || placed ? 1 : 0.44}>
              {rail ? <Railway lines={lines} rails={rails} /> : <Canal lines={lines} />}
            </g>
            {mark && isLit(mark) && <path className={isGlowing(mark) ? 'gaslight' : ''} d={lines} stroke={haloColor(mark)} strokeOpacity={mark === 'selected' ? 0.9 : 0.55} strokeWidth={mark === 'selected' ? 6 : 3} strokeLinecap="round" />}
            {owner && (
              <g transform={tokenTransform(shape)}>
                <g className="token"><LinkToken era={era} color={owner.color} /></g>
              </g>
            )}
            {/* An empty capsule where the barge or engine will go. */}
            {mark && (
              <g transform={tokenTransform(shape)} className={isLit(mark) ? undefined : 'quiet-capsule'}>
                {isLit(mark) && (
                  <g className={isGlowing(mark) ? 'gaslight' : ''}>
                    <rect {...pill(-1.5)} stroke={haloColor(mark)} strokeOpacity="0.4" strokeWidth="4.5" />
                    <rect {...pill(0.6)} stroke="#04210f" strokeOpacity="0.7" strokeWidth="4" />
                  </g>
                )}
                <rect className="focus-ring" {...pill(0.6)}
                  fill={mark === 'selected' ? '#c99a4c' : LEGAL.halo} fillOpacity={mark === 'selected' ? 0.6 : 0.16} stroke={markColor(mark)} strokeWidth="2.8" />
              </g>
            )}
            {mark && <path d={lines} stroke="transparent" strokeWidth="30" pointerEvents="stroke" />}
            {mark && <KeyboardRing d={CAPSULE_RING} transform={tokenTransform(shape)} />}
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
      const fit = Math.min(area.clientWidth / MAP_EXTENT.width, area.clientHeight / MAP_EXTENT.height);
      if (!w || !h || !fit) return;
      const scale = fullBleed ? Math.max(w / MAP_WIDTH, h / MAP_HEIGHT) * 0.96 : fit;
      setFrame({
        width: w / scale, height: h / scale, scale,
        overview: {
          x: MAP_EXTENT.x + MAP_EXTENT.width / 2 + ((w - area.clientWidth) / 2 - area.offsetLeft) / fit,
          y: MAP_EXTENT.y + MAP_EXTENT.height / 2 + ((h - area.clientHeight) / 2 - area.offsetTop) / fit,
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

/** A circle with a point to each side: the arrow keys move the map. */
const COMPASS = 'M-14 0a14 14 0 1 0 28 0a14 14 0 1 0-28 0M-3-5.5l3-3.5 3 3.5M-3 5.5l3 3.5 3-3.5M-5.5-3L-9 0l3.5 3M5.5-3L9 0 5.5 3';

/** Both overlays and the exposed SVG screen matrix use the map's original coordinates. */
export function BoardSvg({
  fullBleed = false, svgRef, cameraRef, networkOverlay, overlay, extraOverlay, state, marks, onSlot, onLink, onMerchant, onHover,
}: BoardProps) {
  const t = useT();
  const svg = useRef<SVGSVGElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const ground = useRef<HTMLDivElement>(null);
  const board = useMemo(() => indexBoard(state), [state]);
  const { safeArea, frame } = useBoardFrame(fullBleed, svg);
  const { view, isOverview, handlers, camera } = usePanZoom(svg, ground, stage, frame.overview, frame.scale);
  useImperativeHandle(svgRef, () => svg.current!, [svg]);
  useImperativeHandle(cameraRef, () => camera);
  const width = frame.width / view.k;
  const height = frame.height / view.k;
  return (
    <div className="relative h-full min-h-0 w-full overflow-hidden">
      <div ref={safeArea} aria-hidden className="board-safe pointer-events-none absolute inset-0" />
      <Terrain ground={ground} />
      {/*
        * The camera slides the whole drawing inside this box, which keeps receiving the pointer. The box also
        * takes the keyboard, so that nothing drawn around the focus can travel with the map.
        */}
      <div
        ref={stage}
        className="board-stage relative h-full w-full cursor-grab touch-none active:cursor-grabbing"
        role="group"
        tabIndex={0}
        aria-label={t('board.label')}
        aria-keyshortcuts="+ - 0 Home ArrowLeft ArrowRight ArrowUp ArrowDown"
        {...handlers}
      >
        <svg
          ref={svg}
          viewBox={`${view.x - width / 2} ${view.y - height / 2} ${width} ${height}`}
          className="board-svg block h-full w-full touch-none select-none"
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
        <svg className="board-nav-cue" viewBox="-20 -20 40 40" fill="none" aria-hidden>
          <path d={COMPASS} stroke="#15100c" strokeWidth="4" />
          <path d={COMPASS} stroke="#ffe4a6" strokeWidth="2" />
        </svg>
      </div>
    </div>
  );
}
