import { memo, type CSSProperties } from 'react';
import { CITIES, cardName, type Card, type Industry } from '@boardgame/game-brass-birmingham';
import { useLocale } from '../../i18n';
import { assetUrl } from '../../lib/assets';
import { REGION_COLORS } from '../../lib/colors';
import { IndustryThumb } from '../board/IndustryArt';

/**
 * The towns of a region share its painting, but no two of them look at it from the same spot. Each has a
 * view of its own, near or far, left or right, and now and then from the opposite bank.
 */
const VIEWS: View[] = [
  { x: 0, y: 0, zoom: 1.04 }, { x: 0.8, y: -0.5, zoom: 1.22, mirrored: true }, { x: -0.7, y: 0.9, zoom: 1.3 },
  { x: -0.9, y: -0.8, zoom: 1.16, mirrored: true }, { x: 0.9, y: 0.4, zoom: 1.28 },
];
/** How far to each side, from -1 to 1. At either end the painting's edge meets the edge of the window. */
interface View { x: number; y: number; zoom: number; mirrored?: boolean }
const TOWNS = new Map(CITIES.map((city) => {
  const index = CITIES.filter((c) => c.region === city.region).findIndex((c) => c.id === city.id);
  return [city.id as string, { region: city.region, view: VIEWS[index % VIEWS.length]! }];
}));

function Painting({ name, view }: { name: string; view?: View }) {
  const shift = (at: number) => `${(at * (view!.zoom - 1) * 50).toFixed(1)}%`;
  return (
    <img src={assetUrl(`assets/cards/${name}.webp`)} alt="" draggable={false} className="card-painting"
      style={view && { transform: `translate(${shift(view.x)}, ${shift(view.y)}) scale(${view.mirrored ? -view.zoom : view.zoom}, ${view.zoom})` }} />
  );
}

/** The town's or the Wild card's name on a swallowtail ribbon, set as large as its width allows. */
function Banner({ name }: { name: string }) {
  // In widths of the letter itself. A long name is set smaller.
  const ems = [...name].reduce((sum, c) => sum + (/[가-힣]/.test(c) ? 0.96 : /[\s\-iI]/.test(c) ? 0.4 : /[mwMW]/.test(c) ? 0.95 : /[A-Z]/.test(c) ? 0.8 : 0.68), 0);
  const size = Math.max(7.6, Math.min(8.9, 76 / ems));
  return (
    <span className="card-banner">
      <span style={{ '--size': `${size.toFixed(2)}cqw`, '--ems': ems.toFixed(2) } as CSSProperties}>{name}</span>
    </span>
  );
}

const Medallions = ({ industries }: { industries: readonly Industry[] }) => (
  <span className="card-medallions" data-count={industries.length}>
    {industries.map((industry) => (
      <span key={industry} className="card-medallion" data-industry={industry}><IndustryThumb industry={industry} /></span>
    ))}
  </span>
);

/**
 * A printed card: an oil painting in an arched window of wrought iron and gold, with what the card is
 * at its top edge, where a tucked hand still shows it. The frame is one baked picture, and every
 * measure is a fraction of the card's width, so the face is the same at any size.
 * Memoized, because the hand and the dragged card render again on every pointer move.
 */
export const CardFace = memo(function CardFace({ card }: { card: Card }) {
  const locale = useLocale();
  const wild = card.type === 'wild-location' || card.type === 'wild-industry';
  const town = card.type === 'location' ? TOWNS.get(card.locationId)! : null;
  const frame = town ? 'location' : wild ? 'wild' : 'industry';
  const paintings = card.type === 'industry' ? card.industries.map((industry) => `ind-${industry}`)
    : [town ? `region-${town.region}` : card.type];
  return (
    <span className="card-frame" data-frame={frame} style={{ '--enamel': town ? REGION_COLORS[town.region] : '#7a5c30' } as CSSProperties}>
      <span className="card-window" data-split={paintings.length > 1}>
        {paintings.map((name) => <Painting key={name} name={name} view={town?.view} />)}
      </span>
      <img src={assetUrl(`assets/cards/frame-${wild ? card.type : frame}.webp`)} alt="" draggable={false} className="card-filigree" />
      {card.type === 'industry' ? <Medallions industries={card.industries} /> : <Banner name={cardName(card)[locale]} />}
    </span>
  );
});
