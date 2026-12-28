import { memo, useImperativeHandle, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode, type RefObject } from 'react';
import {
  BUILD_LOCATIONS,
  LINKS,
  MERCHANT_LOCATIONS,
  tileDefinition,
  type BoardTile,
  type BrassState,
  type BuildLocationId,
  type Industry,
  type LinkId,
  type MerchantBonus,
  type MerchantType,
  type Region,
} from '@boardgame/game-brass-birmingham';
import type { LocalizedText } from '@boardgame/platform-core';
import { Maximize, Minus, Plus } from 'lucide-react';
import {
  bilingual, bilingualLocation, industryName, linkName, locationName, roman, tileName, useLocale, useT, type Locale,
} from '../../i18n';
import { inkOn, playerColor } from '../../lib/colors';
import { BOARD_HEIGHT, BOARD_WIDTH, BOXES, LINK_SHAPES, MERCHANT_WIDTH, RIBBON, SLOT, TAIL, slotOffset } from './geometry';
import { Barrel, Cube } from './icons';
import { IndustryArt, MerchantHandshakeArt } from './IndustryArt';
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
  fullBleed?: boolean;
  svgRef?: RefObject<SVGSVGElement | null>;
  overlay?: ReactNode;
  extraOverlay?: ReactNode;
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

/** The two farms have no printed name, so their ribbons carry a short one. */
const SHORT_NAMES: Record<string, LocalizedText> = {
  'farm-north': { ko: '북부 양조장', en: 'Farm North' },
  'farm-south': { ko: '남부 양조장', en: 'Farm South' },
};
/** Cinzel is wide and Hangul is square; long names shrink to stay inside their ribbon. */
const fit = (text: string, width: number, max: number) =>
  Math.min(max, (width - 12) / (text.length * (/[가-힣]/.test(text) ? 0.95 : 0.72)));

/**
 * From the opening camera a second line of type would be about four pixels tall. Until the reader
 * zooms in, each place shows one larger name instead. `.board-far` in styles.css makes the swap.
 */
const farName = (size: number, shift: number) => ({ '--far-size': `${size}px`, '--far-shift': `${shift}px` }) as CSSProperties;
const FAR_BELOW = 0.95;

const names = (id: string, locale: Locale) => {
  const short = SHORT_NAMES[id];
  return short ? bilingual(short, locale) : bilingualLocation(id, locale);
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
    <radialGradient id="socket-depth" r="0.74">
      <stop offset="0.5" stopColor="#0b0d10" stopOpacity="0" /><stop offset="1" stopColor="#0b0d10" stopOpacity="0.5" />
    </radialGradient>
  </defs>
);

const BAND = RIBBON - 4;
/** A swallowtail ribbon: notched tails behind, folded under a flat band that carries the name. */
function Ribbon({ id, width, color, locale }: { id: string; width: number; color: string; locale: Locale }) {
  const { primary, secondary } = names(id, locale);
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
      <text className="place-name" style={farName(fit(primary, width + 8, 19), secondary ? 5.5 : 1.2)} x={width / 2} y={secondary ? 14.3 : 18.6} fontSize={fit(primary, width + 4, secondary ? 13.5 : 15)} fontWeight="700">{primary}</text>
      {secondary && <text className="place-subname" x={width / 2} y="22.4" fontSize={fit(secondary, width, 7.8)} fontWeight="700" letterSpacing="0.3">{secondary}</text>}
    </g>
  );
}

/** Canal-blue enamel in a brass ring: victory points for each adjacent link. */
function Pips({ count, x, y, r = 4.6 }: { count: number; x: number; y: number; r?: number }) {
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

/** A thick cardboard counter: stepped cut edge below, colored rim and a framed painting above. */
function PlacedTile({ tile, color }: { tile: BoardTile; color: string }) {
  const def = tileDefinition(tile.industry, tile.level);
  const mineral = tile.industry === 'coal' || tile.industry === 'iron' ? tile.industry : null;
  const paint = playerColor(color);
  const middle = SLOT / 2;
  const numeral = (x: number, y: number) => (
    <>
      <rect x={x} y={y} width={roman(tile.level).length > 3 ? 23 : 18} height="16" rx="2.5" fill="#12151a" stroke="url(#burnished)" strokeWidth="1.3" />
      <text x={x + (roman(tile.level).length > 3 ? 11.5 : 9)} y={y + 12.2} fontSize="11.5" fontWeight="700" textAnchor="middle" fill="#f7e4b2" fontFamily={DISPLAY}>{roman(tile.level)}</text>
    </>
  );
  return (
    <g key={String(tile.flipped)} className={tile.flipped ? 'tile-flip' : 'tile-land'}>
      <rect x="-1.5" y="6" width={SLOT + 3} height={SLOT} rx="5" fill="#000" opacity="0.42" />
      <rect y="3" width={SLOT} height={SLOT} rx="4" fill={paint} stroke="#0b0d10" strokeWidth="1.5" />
      <rect y="3" width={SLOT} height={SLOT} rx="4" fill="#000" opacity="0.58" />
      <rect y="1.2" width={SLOT} height={SLOT} rx="4" fill="#cdb98c" stroke="#0b0d10" strokeWidth="0.7" />
      <rect y="-0.5" width={SLOT} height={SLOT} rx="4" fill={paint} stroke="#0b0d10" strokeWidth="1.4" />
      <path d={`M2 ${SLOT - 7}V5q0-3.5 3.5-3.5H${SLOT - 6}`} fill="none" stroke="#fff" strokeOpacity="0.55" strokeWidth="1.3" strokeLinecap="round" />
      <path d={`M${SLOT - 1.8} 6V${SLOT - 6}q0 3.5-3.5 3.5H6`} fill="none" stroke="#000" strokeOpacity="0.35" strokeWidth="1.3" strokeLinecap="round" />
      {tile.flipped ? (
        <>
          <path d={`M0 ${middle}V3.5Q0-.5 4-.5H${SLOT - 4}q4 0 4 4V${middle}z`} fill="#12151a" />
          <path d={`M0 ${middle}h${SLOT}`} stroke="#e3c37e" strokeWidth="1.5" />
          {numeral(4, 5)}
          <rect x="27.5" y="2.5" width="26" height="24" rx="2" fill="#2c3339" stroke="#a9803c" strokeWidth="1" />
          <IndustryArt industry={tile.industry} x={28} y={3} size={25} height={23} />
          <path d={`M3.5 ${middle + 14}l6-10.7h12.4l6 10.7-6 10.7H9.5z`} fill="#0b0d10" opacity="0.55" transform="translate(0.8 1.2)" />
          <path d={`M3.5 ${middle + 13.5}l6-10.7h12.4l6 10.7-6 10.7H9.5z`} fill="#fbf4e2" stroke="#a87b2c" strokeWidth="1.5" />
          <text x="15.7" y={middle + 18.5} fontSize="14" fontWeight="700" textAnchor="middle" fill="#1b1e22">{def.vp}</text>
          <Pips count={def.linkIcons} x={def.linkIcons === 1 ? 42 : 36.5} y={middle + 14} r={5.6} />
          <rect className="tile-shimmer" width={SLOT} height={SLOT} rx="4" fill="#ffd778" pointerEvents="none" />
        </>
      ) : (
        <>
          <rect x="6" y="5.5" width={SLOT - 12} height={SLOT - 12} rx="2" fill="#2c3339" stroke="#0b0d10" strokeWidth="1.5" />
          <IndustryArt industry={tile.industry} x={7} y={6.5} size={SLOT - 14} />
          <rect x="7.5" y="7" width={SLOT - 15} height={SLOT - 15} rx="1.5" fill="none" stroke="#d8b46a" strokeWidth="0.8" opacity="0.85" />
          {tile.resources > 0 && <path d={`M7 ${SLOT - 7.5}V${tile.resources > 3 ? 23 : 37}H${SLOT - 7}V${SLOT - 7.5}z`} fill="#0b0d10" opacity="0.5" />}
          {numeral(3, 2.5)}
          {mineral && Array.from({ length: tile.resources }, (_, i) => (
            <Cube key={i} kind={mineral} size={16.5} x={4.5 + (i % 3) * 16.2} y={tile.resources > 3 ? 21.5 + Math.floor(i / 3) * 15.5 : 36.5} />
          ))}
          {tile.industry === 'brewery' && Array.from({ length: tile.resources }, (_, i) => (
            <Barrel key={i} size={18} x={(SLOT - tile.resources * 20) / 2 + 1 + i * 20} y={30} />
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
  const first = slotOffset(id, 0, location.slots.length);
  const color = 'region' in location ? REGION_COLORS[location.region] : '#4b4a22';
  return (
    <g transform={`translate(${box.x} ${box.y})`} data-testid={`city-${id}`}>
      <g transform={`translate(0 ${box.height - RIBBON})`}><Ribbon id={id} width={box.width} color={color} locale={locale} /></g>
      <rect x={first.x - 3} y="-2" width={box.width - first.x * 2 + 6} height={box.height - RIBBON + 4} rx="5" fill="#000" opacity="0.5" />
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
            {tile && owner
              ? <PlacedTile key={`${tile.industry}${tile.level}${tile.ownerId}`} tile={tile} color={owner.color} />
              : <Socket industries={industries} />}
            {mark && isGlowing(mark) && <rect className="gaslight" x="-7" y="-7" width={SLOT + 14} height={SLOT + 14} rx="10" fill="none" stroke={markColor(mark)} strokeOpacity="0.32" strokeWidth="6" />}
            {mark && (
              <rect opacity={mark === 'edit' ? 0 : undefined} className={`focus-ring ${isGlowing(mark) ? 'gaslight' : ''}`} x="-3" y="-3" width={SLOT + 6} height={SLOT + 6} rx="6" fill="none" stroke={markColor(mark)} strokeWidth="3.5" />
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
function Merchant({ location, state, marks, onMerchant, locale }: {
  location: typeof MERCHANT_LOCATIONS[number]; locale: Locale;
} & Pick<BoardProps, 'state' | 'marks' | 'onMerchant'>) {
  const t = useT();
  const box = BOXES[location.id];
  const spaces = state.merchants.filter((m) => m.locationId === location.id);
  const left = (MERCHANT_WIDTH - (location.slotCount - 1) * PITCH - 60) / 2;
  const center = MERCHANT_WIDTH / 2;
  const { primary, secondary } = names(location.id, locale);
  const bonus = bonusText(location.bonus, t);
  const plate = 'M2 34V12q0-5 5-5h27Q48 7 54 2.5q14-7 28 0Q88 7 102 7h27q5 0 5 5v22z';
  return (
    <g transform={`translate(${box.x} ${box.y})`} data-testid={`merchant-city-${location.id}`}>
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
            transform={`translate(${left + i * PITCH} 37)`}
            data-testid={`merchant-${location.id}-${i}`}
            data-type={space?.type}
            data-beer={space?.beer}
            data-mark={mark}
            {...buttonProps(mark, label, () => onMerchant(space!.id))}
          >
            <title>{label}</title>
            <MerchantShield type={space?.type} />
            {space && space.type !== 'blank' && (space.beer > 0
              ? <g className="token"><Barrel size={18} x={43} y={16} /></g>
              : <ellipse cx="53" cy="35" rx="6" ry="3" fill="#0b0d10" fillOpacity="0.5" stroke="var(--brass)" strokeWidth="1" strokeDasharray="2.5 2" />)}
            {mark && <path className="focus-ring gaslight" d={SHIELD} transform="translate(-2.5 -2.7) scale(1.109)" fill="none" stroke={markColor(mark)} strokeWidth="3.5" />}
          </g>
        );
      })}
      <path d={plate} transform="translate(0 2.5)" fill="#000" opacity="0.5" />
      <path d={plate} fill="url(#wrought)" stroke="#0b0d10" strokeWidth="3.6" />
      <path d={plate} fill="none" stroke="url(#burnished)" strokeWidth="1.8" />
      <path d="M5.5 31V13q0-2.5 2.5-2.5h27Q50 10.5 56 6q12-6 24 0 6 4.5 21 4.5h27q2.5 0 2.5 2.5v18z" fill="none" stroke="#d8b46a" strokeWidth="0.7" opacity="0.8" />
      <g textAnchor="middle" fill="#fdf3d8" fontFamily={DISPLAY} fontWeight="700">
        <text className="place-name" style={farName(fit(primary, 134, 19), secondary ? 7.5 : 1)} x={center} y={secondary ? 18.5 : 25} fontSize={fit(primary, 130, secondary ? 14 : 16)}>{primary}</text>
        {secondary && <text className="place-subname" x={center} y="28.5" fontSize="7.8" letterSpacing="0.3">{secondary}</text>}
      </g>
      {/* Market access and link points flank the bonus, leaving the nameplate to the name. */}
      {[-6, 114].map((x) => <rect key={x} x={x} y="88.5" width="28" height="19" rx="4" fill="url(#wrought)" stroke="#d8b46a" strokeWidth="1.2" />)}
      <path aria-hidden d="M0 95h15m-3.3-3 3.3 3-3.3 3M16 101H1m3.3-3L1 101l3.3 3" fill="none" stroke="#f0d595" strokeWidth="1.6" strokeLinejoin="round" />
      <Pips count={location.linkIcons} x={128 - (location.linkIcons - 1) * 5.5} y={98} r={4.8} />
      <g transform={`translate(${center} 98)`}>
        <title>{t('board.bonus')}</title>
        <path d="M-38-9.5H38l5 9.5-5 9.5H-38L-43 0z" fill="#000" opacity="0.5" transform="translate(0 2)" />
        <path d="M-38-9.5H38l5 9.5-5 9.5H-38L-43 0z" fill="url(#emblem)" stroke="#2b1a08" strokeWidth="1.5" />
        <path d="M-36.5-7H36.5l3.7 7-3.7 7H-36.5L-40.2 0z" fill="none" stroke="#6b4a18" strokeWidth="0.7" />
        <text y="5" textAnchor="middle" fontSize={Math.min(14, 78 / (bonus.length * (/[가-힣]/.test(bonus) ? 0.9 : 0.58)))} fontWeight="700" fill="#1f1405">{bonus}</text>
      </g>
    </g>
  );
}

/** A brass-rimmed plaque carrying a laden barge or a steam locomotive. */
function LinkToken({ era, color }: { era: BrassState['era']; color: string }) {
  const ink = inkOn(color);
  return (
    <>
      <rect x="-24" y="-10" width="48" height="26" rx="6" fill="#000" opacity="0.4" />
      <rect x="-24" y="-13" width="48" height="26" rx="6" fill="#5e4012" stroke="#0b0d10" strokeWidth="1.2" />
      <rect x="-24" y="-14" width="48" height="25" rx="6" fill="#d8b46a" stroke="#0b0d10" strokeWidth="1" />
      <rect x="-21" y="-11.4" width="42" height="19.8" rx="3.5" fill={playerColor(color)} stroke="#3a270a" strokeWidth="1" />
      {era === 'canal' ? (
        <g fill={ink}>
          <path d="M-17-1h33q-1 5-4.5 6h-23q-4.5-1-5.5-6z" />
          <path d="M-13-7.5h9V-2h-9z" />
          <path d="M-1-2q1.5-4 3.5-4T6-2q1.5-3.5 3.5-3.5T13-2z" />
          <path d="M-11.5-6h2.5v2.2h-2.5zM-7.5-6H-5v2.2h-2.5z" fill={playerColor(color)} />
          <path d="M-15.5 1.2h30" stroke={playerColor(color)} strokeWidth="0.9" />
        </g>
      ) : (
        <g fill={ink}>
          <path d="M-16-8.5h9.5v2H-7V-4H7v-4.5h-1V-10h5v1.5h-1V-4q4 0 4 3.5V3h-30V-6.5h-.5z" />
          <path d="M-13.5-6h4v3.2h-4zM-7 0H8" fill={playerColor(color)} stroke={playerColor(color)} strokeWidth="0.9" />
          <path d="M13 3h4.5L14 .2zM-3-6.2h4V-4h-4z" />
          {[-12, -5, 2, 9].map((x) => <circle key={x} cx={x} cy="4.2" r="3" stroke={playerColor(color)} strokeWidth="0.9" />)}
        </g>
      )}
      <path d="M-20-12.6h40" stroke="#fff3cf" strokeWidth="0.9" strokeLinecap="round" />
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
                  <path d={lines} stroke="var(--route-edge)" strokeWidth="16" />
                  <path d={lines} stroke="var(--route-rail-bed)" strokeWidth="13" />
                  <path d={lines} stroke="var(--route-rail)" strokeWidth="11" strokeDasharray="2.5 6" />
                  <path d={lines} stroke="var(--route-rail)" strokeWidth="2.2" />
                </>
              ) : (
                <>
                  <path d={lines} stroke="var(--route-edge)" strokeWidth="16" />
                  <path d={lines} stroke="var(--route-canal-bed)" strokeWidth="13" />
                  <path d={lines} stroke="var(--route-canal)" strokeWidth="2.5" strokeDasharray="11 5" />
                </>
              )}
            </g>
            {mark && mark !== 'edit' && <path className={isGlowing(mark) ? 'gaslight' : ''} d={lines} stroke={markColor(mark)} strokeWidth={mark === 'selected' ? 8 : 4.5} strokeLinecap="round" />}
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
      <rect width="176" height="184" rx="6" fill="var(--plate)" stroke="var(--brass)" strokeWidth="1.8" />
      <rect x="4" y="4" width="168" height="176" rx="4" fill="none" stroke="var(--brass)" strokeWidth="0.7" />
      {rows.map(([mark, label], i) => (
        <g key={label} transform={`translate(14 ${24 + i * 34})`}>
          {mark}
          <text x="50" y="5.5" fontSize="16" fill="var(--ink)">{label}</text>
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
      <BoardDefs />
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

const BOARD = { x: 0, y: 0, width: BOARD_WIDTH, height: BOARD_HEIGHT, scale: 1 };

/** Fit the printed board inside the HUD margins while keeping the entire viewport pannable. */
function useBoardFrame(fullBleed: boolean, svg: RefObject<SVGSVGElement | null>) {
  const home = useRef<HTMLDivElement>(null);
  const [frame, setFrame] = useState(BOARD);
  useLayoutEffect(() => {
    const area = home.current;
    const board = svg.current;
    if (!fullBleed || !area || !board) return;
    const measure = () => {
      const scale = Math.min(area.clientWidth / BOARD_WIDTH, area.clientHeight / BOARD_HEIGHT);
      if (!scale) return;
      setFrame({
        x: BOARD_WIDTH / 2 - (area.offsetLeft + area.clientWidth / 2) / scale,
        y: BOARD_HEIGHT / 2 - (area.offsetTop + area.clientHeight / 2) / scale,
        width: board.clientWidth / scale,
        height: board.clientHeight / scale,
        scale,
      });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(board);
    observer.observe(area);
    return () => observer.disconnect();
  }, [fullBleed, svg]);
  return { home, frame: fullBleed ? frame : BOARD };
}

/** Both overlays and the exposed SVG screen matrix use the map's original coordinates. */
export function BoardSvg({ fullBleed = false, svgRef, overlay, extraOverlay, ...props }: BoardProps) {
  const t = useT();
  const { svg, view, handlers, zoomIn, zoomOut, reset } = usePanZoom();
  useImperativeHandle(svgRef, () => svg.current!, [svg]);
  const { home, frame } = useBoardFrame(fullBleed, svg);
  return (
    <div className="relative h-full min-h-0 w-full overflow-hidden">
      {fullBleed && <div ref={home} aria-hidden className="board-home pointer-events-none absolute" />}
      <svg
        ref={svg}
        viewBox={`${(frame.x - view.x) / view.k} ${(frame.y - view.y) / view.k} ${frame.width / view.k} ${frame.height / view.k}`}
        className={`board-svg block h-full w-full touch-none select-none ${frame.scale * view.k < FAR_BELOW ? 'board-far' : ''}`}
        role="group"
        tabIndex={0}
        aria-label={t('board.label')}
        data-testid="svg-board"
        {...handlers}
      >
        <BoardContent {...props} />
        {overlay}
        {extraOverlay}
      </svg>
      <div className={`hud-glass board-zoom absolute right-2 bottom-2 flex rounded-full p-0.5 ${fullBleed ? 'lg:right-3 lg:bottom-[8.75rem]' : ''}`}>
        <button type="button" className="btn btn-icon" aria-label={t('board.zoomIn')} title={t('board.zoomIn')} data-testid="board-zoom-in" onClick={zoomIn}><Plus size={17} /></button>
        <button type="button" className="btn btn-icon" aria-label={t('board.zoomOut')} title={t('board.zoomOut')} data-testid="board-zoom-out" onClick={zoomOut}><Minus size={17} /></button>
        <button type="button" className="btn btn-icon" aria-label={t('board.reset')} title={t('board.reset')} data-testid="board-zoom-reset" onClick={reset}><Maximize size={16} /></button>
      </div>
    </div>
  );
}
