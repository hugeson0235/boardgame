import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { ROUNDS_PER_ERA, type BrassState, type Era, type PlayerCount } from '@boardgame/game-brass-birmingham';
import { useLocale, type Locale } from '../../i18n';
import type { BannerEvent } from '../../lib/fxTypes';
import { playCue } from '../../lib/sound';
import { transitionBanner } from '../../lib/stateDiffFx';
import type { TableMode } from '../../store/gameStore';
import { useEscapeToSkip, useLoanLedger } from './LoanLedgerOverlay';
import { useFxStep } from './TableEffectsLayer';
import '../../styles/fx.css';

export interface CinematicBannerProps {
  state: BrassState;
  positionKey: string;
  curtained?: boolean;
  mode: TableMode;
}

type Banner = Pick<BannerEvent, 'variant' | 'title' | 'subtitle'> & { key: string; era: Era };

const DURATION = { turn: 1350, round: 1500, era: 2200, gameover: 2200 };

/** What the banner says. A new turn keeps the shared wording; the interstitials have the Steam client's own. */
function bannerFor(before: BrassState, after: BrassState, locale: Locale, key: string): Banner | null {
  const event = transitionBanner(before, after, locale);
  if (!event) return null;
  const { variant } = event;
  const ko = locale === 'ko';
  const base = { key, variant, era: after.era };
  const canal = ko ? '운하 시대' : 'Canal Era';
  const rail = ko ? '철도 시대' : 'Rail Era';
  switch (variant) {
    case 'round': {
      const total = ROUNDS_PER_ERA[after.players.length as PlayerCount];
      const title = ko ? `${after.round} / ${total} 라운드` : `Round ${after.round} / ${total}`;
      return { ...base, title, subtitle: after.era === 'canal' ? canal : rail };
    }
    case 'era': return { ...base, title: ko ? '운하 시대 종료' : 'End of Canal Era', subtitle: `${rail} · 1830 – 1870` };
    case 'gameover': return { ...base, title: ko ? '게임 종료' : 'End of Game' };
    default: return { ...base, title: event.title, subtitle: event.subtitle };
  }
}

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
  const { state, positionKey, curtained, mode } = props;
  const locale = useLocale();
  const [banner, setBanner] = useState<Banner | null>(null);
  const lending = useLoanLedger((s) => s.loan !== null);
  useFxStep(props, (before) => {
    const event = before && bannerFor(before, state, locale, positionKey);
    // At one screen the plaques already show whose turn it is, and at the end the scores are open.
    const next = event && !(event.variant === 'gameover' || (event.variant === 'turn' && mode !== 'online')) ? event : null;
    // A quick first move of the new round must not cut its interstitial short.
    setBanner((now) => (before && now && now.variant !== 'turn' && (!next || next.variant === 'turn') ? now : next));
  });

  // Keep the full display interval and chime for the player on the other side of the curtain.
  const shown = curtained || lending ? null : banner;
  useEffect(() => {
    if (!shown) return;
    // Round banners chime cleanly; turn and era already have dedicated move cues.
    if (shown.variant === 'round') playCue('banner');
    const timer = window.setTimeout(() => setBanner(null), DURATION[shown.variant]);
    return () => window.clearTimeout(timer);
  }, [shown]);
  const skip = () => setBanner(null);
  useEscapeToSkip(shown !== null && shown.variant !== 'turn', skip);

  if (!shown) return null;
  if (shown.variant !== 'turn') return <Interstitial key={shown.key} banner={shown} onSkip={skip} />;
  return (
    <div key={shown.key} className="fx-banner pointer-events-none fixed inset-x-0 z-30"
      data-testid="cinematic-banner" data-variant="turn" aria-hidden="true"
      style={{ '--fx-duration': `${DURATION.turn}ms` } as CSSProperties}>
      <div className="fx-velvet">
        <Filigree />
        <div className="fx-engraving"><span>{shown.title}</span></div>
        <Filigree />
      </div>
    </div>
  );
}

/**
 * The table goes dark and the round or the era is announced, until it fades or is pressed. The scores of an
 * era open in the browser's top layer at the same moment, so this has to join them there to be seen first.
 */
function Interstitial({ banner, onSkip }: { banner: Banner; onSkip(): void }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => ref.current?.showPopover?.(), []);
  return (
    <div ref={ref} popover="manual" className="fx-interstitial" data-testid="cinematic-banner" data-variant={banner.variant}
      aria-hidden="true" onClick={onSkip} style={{ '--fx-duration': `${DURATION[banner.variant]}ms` } as CSSProperties}>
      <div className="fx-announcement">
        <span className="fx-moon" data-era={banner.era} />
        <div className="fx-proclaim">
          <Filigree />
          <strong>{banner.title}</strong>
          <Filigree />
        </div>
        {banner.subtitle && <small>{banner.subtitle}</small>}
      </div>
    </div>
  );
}
