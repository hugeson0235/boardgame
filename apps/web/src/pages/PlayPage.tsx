import { useEffect, useState } from 'react';
import {
  ArrowLeft, Download, Eye, EyeOff, FlaskConical, Hammer, LayoutGrid, Lightbulb, LightbulbOff, MessageSquare, PanelRightClose,
  PanelRightOpen, Pause, Play, Redo2, ScrollText, SlidersHorizontal, Trophy, Undo2, type LucideIcon,
} from 'lucide-react';
import { ROUNDS_PER_ERA, type PlayerCount } from '@boardgame/game-brass-birmingham';
import { BoardSvg } from '../components/board/BoardSvg';
import { CardPreview } from '../components/board/CardPreview';
import { ProgressTrack } from '../components/board/ProgressTrack';
import { TurnOrderTrack } from '../components/board/TurnOrderTrack';
import { ActionFlowProvider, useFlow } from '../components/game/ActionFlow';
import { ActionLog } from '../components/game/ActionLog';
import { ActionWizard } from '../components/game/ActionWizard';
import { GloucesterDevelopModal } from '../components/game/GloucesterDevelopModal';
import { HandBar } from '../components/game/HandBar';
import { HotseatCurtain } from '../components/game/HotseatCurtain';
import { PhysicalMatModal } from '../components/game/PhysicalMatModal';
import { PlayerMatPanel } from '../components/game/PlayerMatPanel';
import { ReplayScrubber } from '../components/game/ReplayScrubber';
import { ResourcePickerPopover } from '../components/game/ResourcePickerPopover';
import { SandboxEditorPanel } from '../components/game/SandboxEditorPanel';
import { ScoreBreakdownModal } from '../components/game/ScoreBreakdownModal';
import { ShortfallModal } from '../components/game/ShortfallModal';
import { UndoVoteBanner } from '../components/game/UndoVoteBanner';
import { ChatPanel } from '../components/ui/ChatPanel';
import { useT, type StringKey } from '../i18n';
import { toastError } from '../store/authStore';
import { useDraftStore } from '../store/draftStore';
import { useGameStore, type Table } from '../store/gameStore';
import { useUiStore } from '../store/uiStore';

type Tab = 'action' | 'mat' | 'log' | 'sandbox' | 'chat';
const TABS: Record<Tab, { label: StringKey; Icon: LucideIcon }> = {
  action: { label: 'tab.action', Icon: Hammer },
  mat: { label: 'tab.mat', Icon: LayoutGrid },
  log: { label: 'tab.log', Icon: ScrollText },
  sandbox: { label: 'tab.sandbox', Icon: SlidersHorizontal },
  chat: { label: 'tab.chat', Icon: MessageSquare },
};

function IconButton({ label, testId, onClick, disabled, children }: {
  label: string; testId: string; onClick(): void; disabled?: boolean; children: React.ReactNode;
}) {
  return (
    <button type="button" className="btn btn-quiet btn-icon !min-h-8 !w-8" aria-label={label} title={label} data-testid={testId} disabled={disabled} onClick={onClick}>
      {children}
    </button>
  );
}

function TableBar({ table }: { table: Table }) {
  const t = useT();
  const store = useGameStore();
  const { hintsEnabled, toggleHints, hotseatCurtainEnabled, setCurtain, navigate, toast } = useUiStore();
  const { local, online } = store;
  const { state, mode, currentId } = table;
  const isLocalPlay = mode === 'hotseat' || mode === 'sandbox';
  const room = online?.room;
  const isPlayer = online?.you?.role === 'player';
  const casual = room?.mode === 'casual';
  const current = state.players.find((p) => p.id === currentId);
  const mine = mode === 'online' && current?.id === online?.you?.id;
  const left = state.actionsRemaining;

  async function send(request: ReturnType<typeof store.send>) {
    const outcome = await request;
    if (!outcome.ok) toast(outcome.error, 'error');
  }
  function leave() {
    store.disconnect();
    navigate({ view: 'hub' });
  }
  const canExport = local || state.gameOver || (casual && isPlayer);
  return (
    <div className="rail z-[6] flex min-h-9 shrink-0 flex-wrap items-center gap-x-3 border-b px-2">
      <IconButton label={t('nav.leaveTable')} testId="btn-leave-table" onClick={leave}><ArrowLeft size={18} /></IconButton>
      <span className="text-muted" data-testid="table-mode">
        {t(`mode.${mode}`)}{room && ` · ${t(room.mode === 'ranked' ? 'setup.ranked' : 'setup.casual')} · ${room.code}`}
      </span>
      <span className="font-medium" data-testid="table-round">{t(`era.${state.era}`)} · {t('table.round', { n: state.round, m: ROUNDS_PER_ERA[state.players.length as PlayerCount] })}</span>
      <span className="flex-1 font-semibold text-accent-text" data-testid="table-turn" aria-live="polite">
        {state.gameOver ? t('table.gameOver') : current && (
          <>{mine ? t('table.yourTurn') : t('table.turnOf', { name: current.displayName })} · {left === 1 ? t('table.actionLeft') : t('table.actionsLeft', { n: left })}</>
        )}
      </span>
      {room && room.spectatorCount > 0 && <span className="text-[13px] text-muted">{t('room.spectators', { n: room.spectatorCount })}</span>}
      <div className="flex items-center">
        {state.gameOver && <IconButton label={t('score.show')} testId="btn-show-score" onClick={() => store.showScoreboard('final')}><Trophy size={17} /></IconButton>}
        {isLocalPlay && local && (
          <>
            <IconButton label={t('table.undo')} testId="btn-undo" disabled={local.step === 0 && local.past.length === 0} onClick={store.undo}><Undo2 size={18} /></IconButton>
            <IconButton label={t('table.redo')} testId="btn-redo" disabled={local.step >= local.doc.actions.length && local.future.length === 0} onClick={store.redo}><Redo2 size={18} /></IconButton>
          </>
        )}
        {casual && isPlayer && !state.gameOver && (
          <>
            <button type="button" className="btn btn-quiet btn-sm" disabled={room.undo !== null || online!.game?.seq === 0 || room.status !== 'playing'} data-testid="btn-request-undo" onClick={() => void send(store.send('undo:request'))}><Undo2 size={16} />{t('table.requestUndo')}</button>
            {room.status === 'paused'
              ? <IconButton label={t('table.resume')} testId="btn-resume" onClick={() => void send(store.send('game:resume'))}><Play size={17} /></IconButton>
              : <IconButton label={t('table.pause')} testId="btn-pause" onClick={() => void send(store.send('game:pause'))}><Pause size={17} /></IconButton>}
          </>
        )}
        {mode !== 'replay' && mode !== 'spectator' && (
          <IconButton label={t(hintsEnabled ? 'table.hintsOff' : 'table.hintsOn')} testId="btn-toggle-hints" onClick={toggleHints}>{hintsEnabled ? <Lightbulb size={17} /> : <LightbulbOff size={17} />}</IconButton>
        )}
        <IconButton label={`${t('hand.openMat')} (M)`} testId="btn-open-mat-modal" onClick={() => useUiStore.getState().setMatModalOpen(true)}><LayoutGrid size={17} /></IconButton>
        {mode === 'hotseat' && (
          <IconButton label={t(hotseatCurtainEnabled ? 'table.curtainOff' : 'table.curtainOn')} testId="btn-toggle-curtain" onClick={() => setCurtain(!hotseatCurtainEnabled)}>{hotseatCurtainEnabled ? <EyeOff size={17} /> : <Eye size={17} />}</IconButton>
        )}
        {mode === 'hotseat' && <IconButton label={t('table.openSandbox')} testId="btn-open-in-sandbox" onClick={store.branchToSandbox}><FlaskConical size={17} /></IconButton>}
        {canExport && mode !== 'replay' && <IconButton label={t('table.exportJson')} testId="btn-export-table" onClick={() => store.exportReplay().catch(toastError)}><Download size={17} /></IconButton>}
      </div>
    </div>
  );
}

function ConnectionNotice() {
  const t = useT();
  const online = useGameStore((s) => s.online);
  if (!online) return null;
  const text = online.status !== 'open' ? t('room.reconnecting') : online.room?.status === 'paused' ? t('table.paused') : null;
  return text && <p role="status" className="border-b border-rust bg-raised px-4 py-1.5 text-danger-text" data-testid="connection-notice">{text}</p>;
}

function BoardArea() {
  const { table, marks, onSlot, onLink, onMerchant } = useFlow();
  return (
    <div className="relative aspect-[4/3] min-h-0 min-w-0 lg:aspect-auto lg:flex-1 lg:py-1.5">
      <BoardSvg state={table.state} marks={marks} onSlot={onSlot} onLink={onLink} onMerchant={onMerchant} overlay={<CardPreview table={table} />} />
      <ResourcePickerPopover />
      <GloucesterDevelopModal />
      <ShortfallModal />
    </div>
  );
}

export function PlayPage({ table }: { table: Table }) {
  const t = useT();
  const { mode, state } = table;
  const [selected, setSelected] = useState<Tab>(mode === 'replay' ? 'log' : 'action');
  const unread = useGameStore((s) => s.online?.chat.length ?? 0);
  const [seen, setSeen] = useState(unread);
  const tabs: Tab[] = [
    ...(mode === 'spectator' || mode === 'replay' ? [] : ['action' as const]),
    'mat', 'log',
    ...(mode === 'sandbox' ? ['sandbox' as const] : []),
    ...(mode === 'online' || mode === 'spectator' ? ['chat' as const] : []),
  ];
  const tab = tabs.includes(selected) ? selected : tabs[0]!;
  const hasNews = tab !== 'chat' && unread > seen;
  // Editing and reviewing need the drawer at once. A game starts with the whole table in view.
  const [open, setOpen] = useState(mode === 'sandbox' || mode === 'replay');
  const kind = useDraftStore((s) => s.kind);
  // A draft is confirmed in the drawer, so starting one always brings the drawer back.
  useEffect(() => {
    if (kind) setOpen(true);
  }, [kind]);
  const matModalOpen = useUiStore((s) => s.matModalOpen);
  const setMatModalOpen = useUiStore((s) => s.setMatModalOpen);
  const curtained = useGameStore((s) => s.awaitingRevealForPlayerId !== null);
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      // The physical key, so it also works while a Korean keyboard layout is active.
      if (event.code !== 'KeyM' || event.repeat || event.ctrlKey || event.metaKey || event.altKey || curtained) return;
      if (event.target instanceof HTMLElement && event.target.closest('input, textarea, select, [contenteditable]')) return;
      event.preventDefault();
      useUiStore.getState().toggleMatModal();
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [curtained]);
  // The mat never outlives its table, nor stays up while the device changes hands.
  useEffect(() => {
    if (curtained) setMatModalOpen(false);
    return () => setMatModalOpen(false);
  }, [curtained, setMatModalOpen]);
  function show(id: Tab) {
    setSelected(id);
    setSeen(unread);
    setOpen(true);
  }
  const drawerLabel = t(open ? 'tab.collapse' : 'tab.expand');

  return (
    <ActionFlowProvider table={table} editing={tab === 'sandbox'}>
      <main className="tabletop flex min-h-0 flex-1 flex-col overflow-y-auto lg:overflow-hidden" data-testid="page-play" data-mode={mode}>
        <TableBar table={table} />
        <ConnectionNotice />
        <UndoVoteBanner />
        <ProgressTrack state={state} />
        <div className="flex flex-1 flex-col lg:min-h-0 lg:flex-row">
          <div className="flex min-w-0 flex-1 flex-col lg:min-h-0">
            <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
              <TurnOrderTrack state={state} currentId={table.currentId} />
              <BoardArea />
            </div>
            {mode === 'replay' && <ReplayScrubber />}
            {mode !== 'spectator' && <HandBar onOpenMat={() => { show('mat'); setMatModalOpen(true); }} />}
          </div>
          <aside className={`leather z-[11] flex shrink-0 flex-col max-lg:border-t lg:min-h-0 lg:border-l-2 ${open ? 'lg:w-[23rem]' : 'lg:w-12'}`} data-testid="drawer" data-open={open}>
            <div className={`flex shrink-0 border-b border-brass/50 ${open ? '' : 'lg:flex-col-reverse lg:border-b-0'}`}>
              <div role="tablist" className={`flex min-w-0 flex-1 ${open ? '' : 'lg:flex-col'}`}>
                {tabs.map((id) => {
                  const { label, Icon } = TABS[id];
                  return (
                    <button
                      key={id}
                      type="button"
                      role="tab"
                      aria-selected={open && tab === id}
                      title={open ? undefined : t(label)}
                      data-testid={`tab-${id}`}
                      className={`flex-1 whitespace-nowrap border-b-2 border-transparent px-1 py-2 text-sm text-muted hover:text-ink aria-selected:border-accent aria-selected:font-semibold aria-selected:text-ink ${open ? '' : 'lg:flex lg:h-12 lg:flex-none lg:items-center lg:justify-center'}`}
                      onClick={() => show(id)}
                    >
                      {!open && <Icon size={19} aria-hidden className="hidden lg:block" />}
                      <span className={open ? '' : 'lg:sr-only'}>{t(label)}</span>
                      {id === 'chat' && hasNews && <span className="ml-1 text-accent-text">({unread - seen})</span>}
                    </button>
                  );
                })}
              </div>
              <button type="button" className={`btn btn-quiet btn-icon shrink-0 text-accent-text ${open ? '' : 'lg:h-11 lg:!w-full'}`} aria-label={drawerLabel} title={drawerLabel} aria-expanded={open} data-testid="btn-drawer-toggle" onClick={() => setOpen(!open)}>
                {open ? <PanelRightClose size={18} /> : <PanelRightOpen size={18} />}
              </button>
            </div>
            {open && (
              <div className="min-h-0 flex-1 overflow-y-auto" role="tabpanel">
                {tab === 'action' && <ActionWizard />}
                {tab === 'mat' && <PlayerMatPanel key={table.handOwnerId} initialPlayerId={table.handOwnerId ?? table.currentId ?? state.turnOrder[0]!} />}
                {tab === 'log' && <ActionLog table={table} />}
                {tab === 'sandbox' && <SandboxEditorPanel table={table} />}
                {tab === 'chat' && <div className="h-96 lg:h-full"><ChatPanel /></div>}
              </div>
            )}
          </aside>
        </div>
      </main>
      <PhysicalMatModal
        open={matModalOpen}
        onClose={() => setMatModalOpen(false)}
        initialPlayerId={table.handOwnerId ?? table.currentId ?? state.turnOrder[0]!}
      />
      <ScoreBreakdownModal table={table} />
      <HotseatCurtain table={table} />
    </ActionFlowProvider>
  );
}
