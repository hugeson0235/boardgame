import { characterName, useLocale, useT } from '../../i18n';
import { useGameStore, type Table } from '../../store/gameStore';
import { useUiStore } from '../../store/uiStore';
import { Medallion } from '../ui/PlayerChip';

/** Fully opaque: nothing of the previous player's table shows while the device changes hands. */
export function HotseatCurtain({ table }: { table: Table }) {
  const t = useT();
  const locale = useLocale();
  const { awaitingRevealForPlayerId, reveal } = useGameStore();
  const setCurtain = useUiStore((s) => s.setCurtain);
  const player = table.state.players.find((p) => p.id === awaitingRevealForPlayerId);
  if (!player) return null;
  const character = characterName(player.characterId, locale);
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`${t('curtain.next')}: ${player.displayName}`}
      data-testid="hotseat-curtain"
      className="fixed inset-0 z-40 flex flex-col items-center justify-center gap-5 bg-surface p-6 text-center"
      style={{ backgroundImage: 'repeating-linear-gradient(90deg, transparent 0 38px, var(--grid) 38px 44px)' }}
    >
      <Medallion color={player.color} name={player.displayName} size={84} />
      <div>
        <p className="text-muted">{t('curtain.next')}</p>
        <h2 className="display text-3xl">{player.displayName}</h2>
        {character && <p className="mt-1 text-muted">{character}</p>}
      </div>
      <button type="button" autoFocus className="btn btn-primary min-h-12 px-8 text-base" data-testid="hotseat-curtain-reveal" onClick={reveal}>
        {t('curtain.reveal')}
      </button>
      <p className="text-muted">{t('curtain.hint')}</p>
      <button type="button" className="btn btn-quiet" data-testid="hotseat-curtain-disable" onClick={() => { setCurtain(false); reveal(); }}>
        {t('curtain.disable')}
      </button>
    </div>
  );
}
