import { useEffect, useState } from 'react';
import { ChevronFirst, ChevronLast, ChevronLeft, ChevronRight, Download, GitBranch, Pause, Play } from 'lucide-react';
import { useLocale, useT } from '../../i18n';
import { logText } from '../../lib/log';
import { toastError } from '../../store/authStore';
import { useGameStore, useLogEntries } from '../../store/gameStore';
import { useUiStore } from '../../store/uiStore';

const PLAY_INTERVAL_MS = 1100;

export function ReplayScrubber() {
  const t = useT();
  const locale = useLocale();
  const { local, goToStep, branchToSandbox, exportReplay } = useGameStore();
  const navigate = useUiStore((s) => s.navigate);
  const entries = useLogEntries();
  const [playing, setPlaying] = useState(false);
  const step = local?.step ?? 0;
  const total = local?.doc.actions.length ?? 0;
  const running = playing && step < total;

  useEffect(() => {
    if (!running) return;
    const timer = window.setTimeout(() => goToStep(step + 1), PLAY_INTERVAL_MS);
    return () => window.clearTimeout(timer);
  }, [running, step, goToStep]);

  if (!local) return null;
  const entry = entries[step - 1];
  const actor = local.states[0]!.players.find((p) => p.id === entry?.playerId)?.displayName;
  const seek = (to: number) => { setPlaying(false); goToStep(to); };
  const playLabel = t(running ? 'replay.pause' : 'replay.play');
  return (
    <section className="hud-glass pointer-events-auto mx-auto flex w-full max-w-3xl flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-brass/70 px-3 py-1.5 text-[13px] shadow-2xl backdrop-blur-md" data-testid="replay-scrubber">
      <div className="flex">
        <button type="button" className="btn btn-quiet btn-icon" aria-label={t('replay.first')} title={t('replay.first')} disabled={step === 0} data-testid="replay-first" onClick={() => seek(0)}><ChevronFirst size={18} /></button>
        <button type="button" className="btn btn-quiet btn-icon" aria-label={t('ui.previous')} title={t('ui.previous')} disabled={step === 0} data-testid="replay-prev" onClick={() => seek(step - 1)}><ChevronLeft size={18} /></button>
        <button type="button" className="btn btn-icon" aria-label={playLabel} title={playLabel} disabled={total === 0} data-testid="replay-play" onClick={() => { if (step >= total) goToStep(0); setPlaying(!running); }}>
          {running ? <Pause size={17} /> : <Play size={17} />}
        </button>
        <button type="button" className="btn btn-quiet btn-icon" aria-label={t('ui.next')} title={t('ui.next')} disabled={step >= total} data-testid="replay-next" onClick={() => seek(step + 1)}><ChevronRight size={18} /></button>
        <button type="button" className="btn btn-quiet btn-icon" aria-label={t('replay.last')} title={t('replay.last')} disabled={step >= total} data-testid="replay-last" onClick={() => seek(total)}><ChevronLast size={18} /></button>
      </div>
      <input
        type="range"
        min={0}
        max={total}
        value={step}
        aria-label={t('replay.position')}
        className="min-w-20 flex-1 accent-[var(--accent)]"
        data-testid="replay-range"
        onChange={(e) => seek(Number(e.target.value))}
      />
      <span className="whitespace-nowrap font-semibold" data-testid="replay-step">{t('replay.step', { n: step, m: total })}</span>
      <span className="order-last min-w-0 basis-full truncate text-muted" aria-live="polite">{entry ? `${actor}: ${logText(entry.event, locale)}` : t('replay.setup')}</span>
      <button type="button" className="btn btn-sm" data-testid="btn-branch-sandbox" onClick={() => { branchToSandbox(); navigate({ view: 'play' }); }}><GitBranch size={15} />{t('replay.branch')}</button>
      <button type="button" className="btn btn-sm" data-testid="btn-export-json" onClick={() => exportReplay().catch(toastError)}><Download size={15} />{t('table.exportJson')}</button>
    </section>
  );
}
