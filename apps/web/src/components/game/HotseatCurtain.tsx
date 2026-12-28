import { characterName, useLocale, useT } from '../../i18n';
import { useGameStore, type Table } from '../../store/gameStore';
import { useUiStore } from '../../store/uiStore';
import { Medallion } from '../ui/PlayerChip';

function Filigree({ flip = false }: { flip?: boolean }) {
  return (
    <svg viewBox="0 0 200 60" className="hidden w-32 shrink-0 md:block lg:w-52" style={flip ? { transform: 'scaleX(-1)' } : undefined} fill="none" stroke="var(--brass)" strokeWidth="2.2" strokeLinecap="round" aria-hidden>
      <path d="M4 30h112" strokeWidth="1.4" />
      <path d="M192 30q-26-30-52-12t-4 28 22-2-6-14-14 6M116 30q-14-22-32-16t-6 20 14-2-6-8M116 30q-14 22-32 16t-6-20" />
      <path d="M40 30q-6-10-14-6t0 9M40 30q-6 10-14 6" />
      <circle cx="4" cy="30" r="3.5" fill="var(--brass-hi)" /><circle cx="116" cy="30" r="4" fill="var(--brass-hi)" />
    </svg>
  );
}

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
      className="tabletop fixed inset-0 z-40 flex flex-col items-center justify-center overflow-y-auto p-6 text-center"
    >
      <div className="flex items-center gap-6">
        <Filigree />
        <div className="relative h-[15rem] w-[19rem] shrink-0 [@media(max-height:640px)]:h-[10rem]" aria-hidden>
          {[-13, 13, 0].map((angle) => (
            <img
              key={angle} src="/assets/card-back.webp" alt="" width={168} height={224}
              className="absolute top-0 left-1/2 h-[14rem] w-auto rounded-[9px] shadow-[0_10px_24px_rgb(0_0_0/0.55)] [@media(max-height:640px)]:h-[9rem]"
              style={{ transform: `translateX(-50%) rotate(${angle}deg)`, transformOrigin: '50% 120%' }}
            />
          ))}
        </div>
        <Filigree flip />
      </div>
      <div className="plaque relative -mt-6 flex w-full max-w-md flex-col items-center px-6 pb-4">
        <div className="-mt-11"><Medallion color={player.color} name={player.displayName} characterId={player.characterId} size={84} /></div>
        <p className="mt-2 text-muted">{t('curtain.next')}</p>
        <h2 className="display text-3xl">{player.displayName}</h2>
        {character && <p className="mt-0.5 text-muted">{character}</p>}
        <button type="button" autoFocus className="btn btn-primary mt-4 min-h-12 px-8 text-base" data-testid="hotseat-curtain-reveal" onClick={reveal}>
          {t('curtain.reveal')}
        </button>
        <p className="mt-3 text-muted">{t('curtain.hint')}</p>
        <button type="button" className="btn btn-quiet" data-testid="hotseat-curtain-disable" onClick={() => { setCurtain(false); reveal(); }}>
          {t('curtain.disable')}
        </button>
      </div>
    </div>
  );
}
