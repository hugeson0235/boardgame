import { memo, type CSSProperties } from 'react';
import { CITIES, cardName, type Card, type Industry, type Region } from '@boardgame/game-brass-birmingham';
import { useLocale } from '../../i18n';
import { IndustryThumb } from '../board/IndustryArt';

/** The enamel of each region: the map's ribbon colors, a little brighter against the black iron. */
const REGION_ENAMEL: Record<Region, string> = {
  teal: '#25857d', blue: '#2c62a4', red: '#a83328', brown: '#a0661f', purple: '#6b428f',
};

/** Neighboring towns share their region's painting, every other one of them seen from the opposite bank. */
const TOWNS = new Map(CITIES.map((city) => {
  const index = CITIES.filter((c) => c.region === city.region).findIndex((c) => c.id === city.id);
  return [city.id as string, { region: city.region, mirrored: index % 2 === 1 }];
}));

function Painting({ name, mirrored = false }: { name: string; mirrored?: boolean }) {
  return <img src={`/assets/cards/${name}.webp`} alt="" draggable={false} className="card-painting" data-mirrored={mirrored} />;
}

/** The town's or the Wild card's name on a swallowtail ribbon, set as large as its width allows. */
function Banner({ name }: { name: string }) {
  // A long name is set smaller first and then a little narrower, like condensed type.
  const ems = [...name].reduce((sum, c) => sum + (/[가-힣]/.test(c) ? 1 : /[\s-]/.test(c) ? 0.42 : 0.78), 0);
  const size = Math.max(9.4, Math.min(12.6, 78 / ems));
  const squeeze = Math.min(1, 78 / (ems * size));
  return (
    <span className="card-banner">
      <span style={{
        '--size': `${size.toFixed(2)}cqw`, '--ems': (ems * squeeze).toFixed(2), transform: squeeze < 1 ? `scaleX(${squeeze.toFixed(3)})` : undefined,
      } as CSSProperties}>{name}</span>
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
    <span className="card-frame" data-frame={frame} style={{ '--enamel': town ? REGION_ENAMEL[town.region] : '#a87722' } as CSSProperties}>
      <span className="card-window" data-split={paintings.length > 1}>
        {paintings.map((name) => <Painting key={name} name={name} mirrored={town?.mirrored} />)}
      </span>
      <img src={`/assets/cards/frame-${frame}.webp`} alt="" draggable={false} className="card-filigree" />
      {card.type === 'industry' ? <Medallions industries={card.industries} /> : <Banner name={cardName(card)[locale]} />}
    </span>
  );
});
