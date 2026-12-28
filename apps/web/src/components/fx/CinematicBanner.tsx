import { useEffect, useState, type CSSProperties } from 'react';
import type { BrassState } from '@boardgame/game-brass-birmingham';
import { useLocale } from '../../i18n';
import type { BannerEvent } from '../../lib/fxTypes';
import { playCue } from '../../lib/sound';
import { transitionBanner } from '../../lib/stateDiffFx';
import type { TableMode } from '../../store/gameStore';
import { useFxStep } from './TableEffectsLayer';
import '../../styles/fx.css';

export interface CinematicBannerProps {
  state: BrassState;
  positionKey: string;
  curtained?: boolean;
  mode: TableMode;
}

const DURATION = { turn: 1350, round: 1650, era: 2200, gameover: 2200 };

function Filigree() {
  return (
    <svg className="fx-filigree" viewBox="0 0 84 54" fill="none" stroke="currentColor" aria-hidden="true">
      <path d="M1 27h48M12 24c31 0 26-18 44-18s19 19 7 16c-6-2-3-10 2-6M12 30c31 0 26 18 44 18s19-19 7-16c-6 2-3 10 2 6" />
      <path d="M25 21c14-5 12-15 27-19M25 33c14 5 12 15 27 19M58 27l-6-6-6 6 6 6zM76 9l6 18-6 18" />
      <path d="M5 23l7 4-7 4-4-4zm46 4 1-2 2 2-2 2z" fill="#fff0ba" />
    </svg>
  );
}

export function CinematicBanner(props: CinematicBannerProps) {
  const { state, positionKey, curtained } = props;
  const locale = useLocale();
  const [banner, setBanner] = useState<BannerEvent | null>(null);
  useFxStep(props, (before) => setBanner(before && transitionBanner(before, state, locale)));

  // Keep the full display interval and chime for the player on the other side of the curtain.
  useEffect(() => {
    if (!banner || curtained) return;
    // Round banners chime cleanly; turn and era already have dedicated move cues.
    if (banner.variant === 'round') playCue('banner');
    const timer = window.setTimeout(() => setBanner(null), DURATION[banner.variant]);
    return () => window.clearTimeout(timer);
  }, [banner, curtained]);

  if (!banner || curtained) return null;
  return (
    <div key={positionKey} className="fx-banner pointer-events-none fixed inset-x-0 z-30"
      data-testid="cinematic-banner" data-variant={banner.variant} aria-hidden="true"
      style={{ '--fx-duration': `${DURATION[banner.variant]}ms` } as CSSProperties}>
      <div className="fx-velvet">
        <Filigree />
        <div className="fx-engraving">
          <span>{banner.title}</span>
          {banner.subtitle && <small>{banner.subtitle}</small>}
        </div>
        <Filigree />
      </div>
    </div>
  );
}
