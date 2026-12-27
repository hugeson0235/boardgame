import { useT } from '../../i18n';
import { useGameStore } from '../../store/gameStore';
import { useUiStore } from '../../store/uiStore';

export function UndoVoteBanner() {
  const t = useT();
  const { online, send } = useGameStore();
  const undo = online?.room?.undo;
  if (!online?.room || !undo) return null;
  const nameOf = (id: string) => online.room!.seats.find((s) => s.playerId === id)?.displayName ?? '';
  const me = online.you?.role === 'player' ? online.you.id : null;
  const mayVote = me !== null && undo.pending.includes(me);
  async function vote(approve: boolean) {
    const outcome = await send('undo:vote', { approve });
    if (!outcome.ok) useUiStore.getState().toast(outcome.error, 'error');
  }
  return (
    <div role="alert" className="flex flex-wrap items-center gap-3 border-b border-brass bg-raised px-4 py-2" data-testid="undo-banner">
      <span className="font-medium">{t('undo.asks', { name: nameOf(undo.requestedBy) })}</span>
      <span className="flex-1 text-muted">{t('undo.waiting', { names: undo.pending.map(nameOf).join(', ') })}</span>
      {mayVote && (
        <>
          <button type="button" className="btn btn-primary btn-sm" data-testid="undo-approve" onClick={() => void vote(true)}>{t('undo.approve')}</button>
          <button type="button" className="btn btn-sm" data-testid="undo-reject" onClick={() => void vote(false)}>{t('undo.reject')}</button>
        </>
      )}
      {me === undo.requestedBy && <button type="button" className="btn btn-sm" data-testid="undo-withdraw" onClick={() => void vote(false)}>{t('undo.withdraw')}</button>}
    </div>
  );
}
