import type { ReactNode } from 'react';
import { CITIES, cardName, type Card, type CityId } from '@boardgame/game-brass-birmingham';
import { bilingual, useLocale, useT, type StringKey } from '../../i18n';
import { REGION_COLORS } from '../board/BoardSvg';
import { IndustryIcon } from '../board/icons';

type Scene = 'mill' | 'kilns' | 'minster' | 'colliery' | 'ironworks' | 'maltings';
/** What each town was known for. */
const SCENES: Record<CityId, Scene> = {
  birmingham: 'ironworks', coventry: 'minster', coalbrookdale: 'ironworks', derby: 'mill', 'stoke-on-trent': 'kilns',
  belper: 'mill', leek: 'mill', stone: 'maltings', uttoxeter: 'maltings', stafford: 'minster', 'burton-on-trent': 'maltings',
  cannock: 'colliery', dudley: 'colliery', kidderminster: 'mill', wolverhampton: 'ironworks', worcester: 'minster',
  tamworth: 'colliery', walsall: 'ironworks', nuneaton: 'colliery', redditch: 'mill',
};

const LIT = '#f0c469';
/** Skylines on a 64×46 plate, standing on y=40. */
const SKYLINES: Record<Scene, ReactNode> = {
  mill: (
    <>
      <path d="M8 40V20h30v20zM6.5 20 23 13.5 39.5 20zM42 40V6.500h4.500L47.5 40zM50 40V27h9v13z" />
      <path d="M11 23h3v4h-3zM17 23h3v4h-3zM23 23h3v4h-3zM29 23h3v4h-3zM11 31h3v4h-3zM17 31h3v4h-3zM23 31h3v4h-3zM29 31h3v4h-3z" fill={LIT} />
      <path d="M44 5q-4-3-9-1M45 4q3-3.5 9-2" fill="none" stroke="currentColor" strokeWidth="1.6" opacity="0.5" />
    </>
  ),
  kilns: (
    <>
      <path d="M5 40q-1-13 5-19l1-7h5l1 7q6 6 5 19zM24 40q-1-17 6-24l1-8h5l1 8q7 7 6 24zM45 40q-1-12 4-17l1-6h4l1 6q5 5 4 17z" />
      <path d="M11 40v-5q2.5-3 5 0v5zM31 40v-6q2.5-3 5 0v6zM50 40v-5q2-2.5 4 0v5z" fill={LIT} />
      <path d="M33 7q-3-3 1-5" fill="none" stroke="currentColor" strokeWidth="1.6" opacity="0.5" />
    </>
  ),
  minster: (
    <>
      <path d="M12 40V22l5-15 5 15v18zM22 40V25h24v15zM42 40V22l5-15 5 15v18zM22 25l12-7 12 7zM29 25l5-17 5 17z" />
      <path d="M15.5 26q1.5-3 3 0v6h-3zM45.5 26q1.5-3 3 0v6h-3zM26 30q1.5-3 3 0v6h-3zM39 30q1.5-3 3 0v6h-3z" fill={LIT} />
      <circle cx="34" cy="30" r="3" fill={LIT} />
    </>
  ),
  colliery: (
    <>
      <path d="M23 40 30 13h5l7 27h-3l-2.5-10h-8L26 40zM32 17 52 40h-4L31 20z" />
      <circle cx="32.5" cy="12" r="6" fill="none" stroke="currentColor" strokeWidth="1.8" />
      <path d="M32.5 6v12M26.5 12h12M28.3 7.800l8.4 8.400M36.7 7.800l-8.4 8.4" stroke="currentColor" strokeWidth="0.9" />
      <path d="M5 40V29l7-4 7 4v11zM50 40l5-7 6 7z" />
      <path d="M8 32h3v4H8zM13 32h3v4h-3z" fill={LIT} />
    </>
  ),
  ironworks: (
    <>
      <path d="M6 40V11h4l1 29zM14 40V17h4l1 23zM22 40V26l9-5v5l9-5v5l9-5v19zM52 40l1.5-17h5L60 40z" />
      <path d="M25 30h4v5h-4zM32 30h4v5h-4zM39 30h4v5h-4zM55 40v-5h3v5z" fill={LIT} />
      <path d="M8 9q3-4 8-3t9-3M16 15q4-3 9-2M56 21q-2-4 2-7" fill="none" stroke="currentColor" strokeWidth="1.6" opacity="0.5" />
    </>
  ),
  maltings: (
    <>
      <path d="M6 40V25l7-14h3l7 14v15zM23 40V28h20v12zM43 40V25l6-14h3l6 14v15zM21.5 28 33 22l11.5 6zM12.5 11V7h4v4zM48.5 11V7h4v4z" />
      <path d="M12 29h4v4h-4zM27 31h3v4h-3zM36 31h3v4h-3zM49 29h3v4h-3z" fill={LIT} />
    </>
  ),
};

function Plate({ color, children }: { color: string; children: ReactNode }) {
  return (
    <svg viewBox="0 0 72 54" className="block h-auto w-full" aria-hidden>
      <rect x="1" y="1" width="70" height="52" rx="4" fill="#e4d2a8" stroke="#8a6121" strokeWidth="1.2" />
      <circle cx="36" cy="30" r="21" fill="#f3e4bd" />
      <path d="M36 30 4 12M36 30 20 3M36 30V2M36 30 52 3M36 30 68 12M36 30H2M36 30h68" stroke="#c9ad6e" strokeWidth="0.8" opacity="0.7" />
      <g style={{ color }} fill="currentColor">{children}</g>
      <rect x="3.2" y="3.2" width="65.6" height="47.6" rx="2.5" fill="none" stroke="#8a6121" strokeWidth="0.6" />
    </svg>
  );
}

const NAME_WIDTH = 61;
/** One line of the name. Long names shrink a little, then set narrower, like condensed type. */
function Line({ text, largest, smallest, className }: { text: string; largest: number; smallest: number; className: string }) {
  const ems = [...text].reduce((sum, c) => sum + (/[가-힣]/.test(c) ? 0.95 : /[\s/-]/.test(c) ? 0.35 : 0.57), 0);
  const fontSize = Math.max(smallest, Math.min(largest, NAME_WIDTH / ems));
  const squeeze = Math.min(1, NAME_WIDTH / (ems * fontSize));
  return (
    <span className={`block origin-left whitespace-nowrap leading-[1.12] ${className}`} style={{ fontSize, ...(squeeze < 1 ? { transform: `scaleX(${squeeze.toFixed(3)})` } : {}) }}>{text}</span>
  );
}

const CORNERS = ['left-[3px] top-[3px]', 'right-[3px] top-[3px]', 'left-[3px] bottom-[3px]', 'right-[3px] bottom-[3px]'];

/** A printed card: region banner, engraved plate and the name in both languages. */
export function CardFace({ card }: { card: Card }) {
  const t = useT();
  const locale = useLocale();
  const { primary, secondary } = bilingual(cardName(card), locale);
  const color = card.type === 'location' ? REGION_COLORS[CITIES.find((c) => c.id === card.locationId)!.region]
    : card.type === 'industry' ? '#2f3a47' : '#6b4a12';
  const kind: StringKey = card.type === 'location' ? 'hand.location' : card.type === 'industry' ? 'hand.industry' : 'hand.wild';
  return (
    <span className="relative flex h-full w-full flex-col overflow-hidden rounded-[7px] border-2 border-[#17120b] bg-[#f3e8cd] p-[3px] text-left text-[#1e1a12]">
      <span className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-[3px] border border-[#8a6121]">
        <span className="block border-b border-[#d8b46a] px-2 py-[2px] text-[11px] font-semibold leading-[1.05rem] text-[#fdf8ec]" style={{ background: color }}>{t(kind)}</span>
        <span className="block px-[3px] pt-[3px]">
          <Plate color={color}>
            {card.type === 'location' ? (
              <g transform="translate(4 6)">
                {SKYLINES[SCENES[card.locationId]]}
                <path d="M2 40h60v1.500H2z" />
                <path d="M6 44h12M24 44h20M50 44h8" stroke="currentColor" strokeWidth="0.9" opacity="0.6" />
              </g>
            ) : card.type === 'industry' ? (
              card.industries.map((industry, i) => (
                <IndustryIcon key={industry} industry={industry} size={card.industries.length > 1 ? 28 : 36} x={card.industries.length > 1 ? 7 + i * 30 : 18} y={card.industries.length > 1 ? 13 : 9} />
              ))
            ) : (
              <path d="m36 7 4.5 13.500L56 27l-15.5 6.500L36 47l-4.5-13.500L16 27l15.5-6.500z" stroke="#f3e4bd" strokeWidth="1" />
            )}
          </Plate>
        </span>
        <span className="flex min-h-0 flex-1 flex-col justify-center px-[3px] leading-tight">
          {(locale === 'ko' ? [primary] : primary.split(' / ')).map((line) => <Line key={line} text={line} largest={13} smallest={11} className="font-bold" />)}
          {secondary?.split(' / ').map((line) => <Line key={line} text={line} largest={10} smallest={9} className="text-[#4d4330]" />)}
        </span>
      </span>
      {CORNERS.map((at) => <span key={at} className={`absolute ${at} size-[5px] rounded-full border border-[#5e4012] bg-[#e3bd68]`} />)}
    </span>
  );
}
