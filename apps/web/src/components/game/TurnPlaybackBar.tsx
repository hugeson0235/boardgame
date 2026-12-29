import { SkipForward } from 'lucide-react';
import { useLocale } from '../../i18n';
import { logText } from '../../lib/log';
import type { PlaybackStep } from './useTurnPlayback';
import '../../styles/network-playback.css';

interface TurnPlaybackBarProps {
  activeStep: PlaybackStep | null;
  stepIndex: number;
  totalSteps: number;
  onSkip(): void;
}

export function TurnPlaybackBar({ activeStep, stepIndex, totalSteps, onSkip }: TurnPlaybackBarProps) {
  const locale = useLocale();
  if (!activeStep) return null;
  const summary = logText(activeStep.event, locale);
  return (
    <div className="turn-playback-bar" data-testid="turn-playback-bar">
      <div className="turn-playback-summary" role="status" aria-atomic="true">
        <span className="turn-playback-badge">
          <i aria-hidden="true" style={{ backgroundColor: activeStep.playerColor }} />
          {locale === 'ko' ? '상대 턴' : 'Opponent'} {stepIndex + 1}/{totalSteps}
        </span>
        <strong title={activeStep.playerName}>{activeStep.playerName}</strong>
        <span className="turn-playback-event" title={summary}>{summary}</span>
      </div>
      <button type="button" data-testid="btn-skip-playback" onClick={onSkip}>
        <SkipForward size={14} aria-hidden="true" />
        {locale === 'ko' ? '건너뛰기' : 'Skip'}
      </button>
    </div>
  );
}
