import { useCallback, useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import {
  ArrowLeft, Download, Eye, EyeOff, FlaskConical, LayoutGrid, Lightbulb, LightbulbOff, Menu, MessageSquare,
  PanelRightClose, PanelRightOpen, Pause, Play, Redo2, ScrollText, Ship, SlidersHorizontal, TrainFront,
  Trophy, Undo2, X, type LucideIcon,
} from 'lucide-react';
import { ROUNDS_PER_ERA, type BrassState, type PlayerCount } from '@boardgame/game-brass-birmingham';
import { BoardSvg } from '../components/board/BoardSvg';
import { CardPreview } from '../components/board/CardPreview';
import { LegendPopover } from '../components/board/LegendPopover';
import { MarketDock } from '../components/board/MarketDock';
import type { CameraHandle } from '../components/board/usePanZoom';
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
import { Modal } from '../components/ui/Modal';
import { useLocale, useT, type StringKey } from '../i18n';
import { toastError } from '../store/authStore';
import { useDraftStore } from '../store/draftStore';
import { useGameStore, type Table, type TableMode } from '../store/gameStore';
import { useUiStore } from '../store/uiStore';

export interface PlayPageSlots {
  renderNetworkOverlay?: (ctx: { state: BrassState; playerId: string | null }) => ReactNode;
  renderTurnPlayback?: (ctx: { table: Table; curtained: boolean; panTo: (point: { x: number; y: number }) => void }) => ReactNode;
  renderTacticalButtons?: (ctx: { table: Table }) => ReactNode;
  renderAmbient?: (ctx: { state: BrassState; svgRef: RefObject<SVGSVGElement | null> }) => ReactNode;
  renderEffects?: (ctx: {
    state: BrassState; positionKey: string; mode: TableMode; svgRef: RefObject<SVGSVGElement | null>; suppress: boolean;
  }) => ReactNode;
  renderBanner?: (ctx: { state: BrassState; positionKey: string; curtained: boolean; mode: TableMode }) => ReactNode;
  renderGameMenu?: (ctx: { open: boolean; onClose: () => void; table: Table }) => ReactNode;
}

type Tab = 'mat' | 'log' | 'sandbox' | 'chat';
const TABS: Record<Tab, { label: StringKey; Icon: LucideIcon }> = {
  mat: { label: 'tab.mat', Icon: LayoutGrid },
  log: { label: 'tab.log', Icon: ScrollText },
  sandbox: { label: 'tab.sandbox', Icon: SlidersHorizontal },
  chat: { label: 'tab.chat', Icon: MessageSquare },
};

function IconButton({ label, testId, onClick, disabled, children, expanded, shortcut }: {
  label: string; testId: string; onClick(): void; disabled?: boolean; children: ReactNode;
  expanded?: boolean; shortcut?: string;
}) {
  return (
    <button type="button" className="brass-tool" aria-label={label} title={label} data-testid={testId}
      aria-expanded={expanded} aria-keyshortcuts={shortcut} disabled={disabled} onClick={onClick}>
      {children}
    </button>
  );
}

function TableCrest({ table }: { table: Table }) {
  const t = useT();
  const online = useGameStore((s) => s.online);
  const room = online?.room;
  const { state, mode, currentId } = table;
  const current = state.players.find((p) => p.id === currentId);
  const mine = mode === 'online' && current?.id === online?.you?.id;
  const left = state.actionsRemaining;
  const Era = state.era === 'canal' ? Ship : TrainFront;
  const turn = state.gameOver ? t('table.gameOver') : current
    ? `${mine ? t('table.yourTurn') : t('table.turnOf', { name: current.displayName })} · ${left === 1 ? t('table.actionLeft') : t('table.actionsLeft', { n: left })}`
    : '';
  return (
    <header className="hud-glass table-crest pointer-events-auto flex items-center gap-2 whitespace-nowrap">
      <span className="barrel-seal flex size-7 shrink-0 items-center justify-center"><Era size={17} aria-hidden /></span>
      <div className="min-w-0 flex-1">
        <div className="flex items-center justify-between gap-2">
          <div className="display shrink-0" data-testid="table-round">
            {t(`era.${state.era}`)} · {t('table.round', { n: state.round, m: ROUNDS_PER_ERA[state.players.length as PlayerCount] })}
          </div>
          <div className="truncate text-[11px] text-muted" data-testid="table-mode">
            {t(`mode.${mode}`)}{room && ` · ${t(room.mode === 'ranked' ? 'setup.ranked' : 'setup.casual')} · ${room.code}`}
          </div>
        </div>
        <div className="flex justify-between gap-1 text-xs">
          <div className="truncate font-semibold text-accent-text" data-testid="table-turn" aria-live="polite" title={turn}>{turn}</div>
          {room && room.spectatorCount > 0 && <span className="shrink-0 text-muted">{t('room.spectators', { n: room.spectatorCount })}</span>}
        </div>
      </div>
    </header>
  );
}

function TableTools({ table, drawerOpen, onToggleDrawer, onMenu, onMat, newMessages, tacticalButtons }: {
  table: Table; drawerOpen: boolean; onToggleDrawer(): void; onMenu(): void; onMat(): void; newMessages: number; tacticalButtons?: ReactNode;
}) {
  const t = useT();
  const locale = useLocale();
  const store = useGameStore();
  const { hintsEnabled, toggleHints, toast } = useUiStore();
  const { local, online } = store;
  const { state, mode } = table;
  const room = online?.room;
  const menuLabel = locale === 'ko' ? '게임 메뉴 (Esc)' : 'Game menu (Esc)';
  const drawerLabel = t(drawerOpen ? 'tab.collapse' : 'tab.expand');

  async function send(request: ReturnType<typeof store.send>) {
    const outcome = await request;
    if (!outcome.ok) toast(outcome.error, 'error');
  }

  return (
    <div className="hud-glass table-tools pointer-events-auto relative flex items-center justify-end rounded-full p-1">
      {tacticalButtons}
      {state.gameOver && <IconButton label={t('score.show')} testId="btn-show-score" onClick={() => store.showScoreboard('final')}><Trophy size={17} /></IconButton>}
      {local && mode !== 'replay' && (
        <>
          <IconButton label={t('table.undo')} testId="btn-undo" disabled={local.step === 0 && local.past.length === 0} onClick={store.undo}><Undo2 size={18} /></IconButton>
          <IconButton label={t('table.redo')} testId="btn-redo" disabled={local.step >= local.doc.actions.length && local.future.length === 0} onClick={store.redo}><Redo2 size={18} /></IconButton>
        </>
      )}
      {room?.mode === 'casual' && online?.you?.role === 'player' && !state.gameOver && (
        <>
          <IconButton label={t('table.requestUndo')} testId="btn-request-undo" disabled={room.undo !== null || online.game?.seq === 0 || room.status !== 'playing'} onClick={() => void send(store.send('undo:request'))}><Undo2 size={18} /></IconButton>
          {room.status === 'paused'
            ? <IconButton label={t('table.resume')} testId="btn-resume" onClick={() => void send(store.send('game:resume'))}><Play size={17} /></IconButton>
            : <IconButton label={t('table.pause')} testId="btn-pause" onClick={() => void send(store.send('game:pause'))}><Pause size={17} /></IconButton>}
        </>
      )}
      {mode !== 'replay' && mode !== 'spectator' && (
        <IconButton label={t(hintsEnabled ? 'table.hintsOff' : 'table.hintsOn')} testId="btn-toggle-hints" onClick={toggleHints}>{hintsEnabled ? <Lightbulb size={17} /> : <LightbulbOff size={17} />}</IconButton>
      )}
      <IconButton label={`${t('hand.openMat')} (M)`} testId="btn-open-mat-modal" shortcut="M" onClick={onMat}><LayoutGrid size={17} /></IconButton>
      <LegendPopover />
      <IconButton label={drawerLabel} testId="btn-drawer-toggle" expanded={drawerOpen} onClick={onToggleDrawer}>
        {drawerOpen ? <PanelRightClose size={18} /> : <PanelRightOpen size={18} />}
        {newMessages > 0 && <span className="barrel-seal absolute -top-1 -right-1 rounded-full px-1 text-xs">{newMessages}</span>}
      </IconButton>
      <IconButton label={menuLabel} testId="btn-game-menu" shortcut="Escape" onClick={onMenu}><Menu size={19} /></IconButton>
    </div>
  );
}

/** Keep table navigation available when the embedding shell supplies no game menu. */
function TableMenu({ table, onClose }: { table: Table; onClose(): void }) {
  const t = useT();
  const locale = useLocale();
  const store = useGameStore();
  const { hotseatCurtainEnabled, setCurtain, navigate } = useUiStore();
  const canExport = store.local || table.state.gameOver || (store.online?.room?.mode === 'casual' && store.online.you?.role === 'player');
  return (
    <Modal title={locale === 'ko' ? '게임 메뉴' : 'Game menu'} onClose={onClose} testId="game-menu" width="22rem">
      <div className="grid gap-2">
        <button type="button" className="btn btn-primary" onClick={onClose}><Play size={16} />{locale === 'ko' ? '게임으로 돌아가기' : 'Return to game'}</button>
        {table.mode === 'hotseat' && (
          <>
            <button type="button" className="btn" data-testid="btn-toggle-curtain" onClick={() => setCurtain(!hotseatCurtainEnabled)}>
              {hotseatCurtainEnabled ? <EyeOff size={17} /> : <Eye size={17} />}{t(hotseatCurtainEnabled ? 'table.curtainOff' : 'table.curtainOn')}
            </button>
            <button type="button" className="btn" data-testid="btn-open-in-sandbox" onClick={store.branchToSandbox}><FlaskConical size={17} />{t('table.openSandbox')}</button>
          </>
        )}
        {canExport && table.mode !== 'replay' && <button type="button" className="btn" data-testid="btn-export-table" onClick={() => store.exportReplay().catch(toastError)}><Download size={17} />{t('table.exportJson')}</button>}
        <button type="button" className="btn" data-testid="btn-leave-table" onClick={() => { store.disconnect(); navigate({ view: 'hub' }); }}><ArrowLeft size={18} />{t('nav.leaveTable')}</button>
      </div>
    </Modal>
  );
}

function ConnectionNotice() {
  const t = useT();
  const online = useGameStore((s) => s.online);
  if (!online) return null;
  const text = online.status !== 'open' ? t('room.reconnecting') : online.room?.status === 'paused' ? t('table.paused') : null;
  return text && <p role="status" className="hud-glass rounded-lg px-4 py-1.5 text-center text-danger-text" data-testid="connection-notice">{text}</p>;
}

function BoardArea({ svgRef, cameraRef, networkOverlay }: {
  svgRef: RefObject<SVGSVGElement | null>; cameraRef: RefObject<CameraHandle | null>; networkOverlay?: ReactNode;
}) {
  const { table, marks, onSlot, onLink, onMerchant } = useFlow();
  return (
    <div className="board-stage absolute inset-0">
      <BoardSvg fullBleed svgRef={svgRef} cameraRef={cameraRef} networkOverlay={networkOverlay}
        state={table.state} marks={marks} onSlot={onSlot} onLink={onLink}
        onMerchant={onMerchant} overlay={<CardPreview table={table} />} />
    </div>
  );
}

export function PlayPage({
  table, renderGameMenu, renderAmbient, renderEffects, renderBanner, renderNetworkOverlay, renderTurnPlayback, renderTacticalButtons,
}: { table: Table } & PlayPageSlots) {
  const t = useT();
  const { mode, state, positionKey } = table;
  const svgRef = useRef<SVGSVGElement>(null);
  const cameraRef = useRef<CameraHandle>(null);
  const panTo = useCallback((point: { x: number; y: number }) => cameraRef.current?.panTo(point), []);
  const [menuOpen, setMenuOpen] = useState(false);
  const [open, setOpen] = useState(mode === 'sandbox' || mode === 'replay');
  const [tab, setTab] = useState<Tab>(mode === 'replay' ? 'log' : 'mat');
  const editing = open && tab === 'sandbox';
  const unread = useGameStore((s) => s.online?.chat.length ?? 0);
  const [seen, setSeen] = useState(unread);
  const newMessages = open && tab === 'chat' ? 0 : Math.max(0, unread - seen);
  const tabs: Tab[] = ['mat', 'log'];
  if (mode === 'sandbox') tabs.push('sandbox');
  if (mode === 'online' || mode === 'spectator') tabs.push('chat');

  const [inspected, setInspected] = useState<string>();
  const matModalOpen = useUiStore((s) => s.matModalOpen);
  const setMatModalOpen = useUiStore((s) => s.setMatModalOpen);
  const curtained = useGameStore((s) => s.awaitingRevealForPlayerId !== null);
  const drafting = useDraftStore((s) => !!(s.kind || s.cardId || s.draggingCardId));
  const defaultPlayer = table.handOwnerId ?? table.currentId ?? state.turnOrder[0]!;
  const inspect = (id?: string) => {
    setInspected(id);
    setMatModalOpen(true);
  };

  useEffect(() => {
    if (open && tab === 'chat') setSeen(unread);
  }, [open, tab, unread]);
  useEffect(() => {
    if (editing && drafting) setOpen(false);
  }, [editing, drafting]);
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.defaultPrevented || event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
      const draft = useDraftStore.getState();
      const dialog = document.querySelector('dialog[open]');
      if (event.key === 'Escape') {
        if (draft.draggingCardId !== null) {
          event.preventDefault();
          draft.setDraggingCard(null);
          return;
        }
        // Native dialogs, including the mat and menu, own their cancel events.
        if (matModalOpen || dialog || curtained) return;
        event.preventDefault();
        if (draft.kind) draft.reset();
        else setMenuOpen((value) => !value);
        return;
      }
      if (event.code !== 'KeyM' || curtained || menuOpen || draft.draggingCardId !== null) return;
      if (event.target instanceof HTMLElement && event.target.closest('input, textarea, select, [contenteditable]')) return;
      if (dialog && !matModalOpen) return;
      event.preventDefault();
      setInspected(undefined);
      setMatModalOpen(!matModalOpen);
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [curtained, menuOpen, matModalOpen, setMatModalOpen]);
  useEffect(() => {
    if (curtained) {
      setMenuOpen(false);
      setMatModalOpen(false);
    }
    return () => setMatModalOpen(false);
  }, [curtained, setMatModalOpen]);

  function show(next: Tab) {
    if (next === 'sandbox') useDraftStore.getState().reset();
    setTab(next);
    setOpen(true);
  }
  const closeMenu = () => setMenuOpen(false);

  return (
    <ActionFlowProvider table={table} editing={editing}>
      <main className="tabletop-world relative h-dvh w-screen overflow-hidden select-none" data-testid="page-play" data-mode={mode} inert={curtained}>
        <BoardArea svgRef={svgRef} cameraRef={cameraRef}
          networkOverlay={renderNetworkOverlay?.({ state, playerId: table.handOwnerId ?? table.currentId })} />
        {renderAmbient?.({ state, svgRef })}
        <div className="table-head pointer-events-none absolute z-20">
          <TurnOrderTrack state={state} currentId={table.currentId} onInspectPlayer={inspect} />
          <div className="table-progress min-w-0">
            <TableCrest table={table} />
            <ProgressTrack state={state} />
            <div className="table-notices">
              <ConnectionNotice />
              <UndoVoteBanner />
              {renderTurnPlayback?.({ table, curtained, panTo })}
            </div>
          </div>
          <TableTools table={table} drawerOpen={open} onToggleDrawer={() => open ? setOpen(false) : show(tab)}
            onMenu={() => setMenuOpen(true)} onMat={() => inspect()} newMessages={newMessages}
            tacticalButtons={renderTacticalButtons?.({ table })} />
        </div>
        <MarketDock coal={state.coalMarket} iron={state.ironMarket} drawerOpen={open} />
        <div className="table-decisions pointer-events-none absolute z-20">
          <ResourcePickerPopover />
          <GloucesterDevelopModal />
          <ShortfallModal />
        </div>
        <aside className="leather reference-drawer absolute z-30 flex flex-col rounded-lg border border-brass"
          data-testid="drawer" data-open={open} inert={!open} aria-hidden={!open}>
          {open && (
            <>
              <div className="flex shrink-0 border-b border-brass/50 px-1">
                <div role="tablist" className="flex min-w-0 flex-1">
                  {tabs.map((id) => {
                    const { label, Icon } = TABS[id];
                    return (
                      <button key={id} type="button" role="tab" aria-selected={tab === id} data-testid={`tab-${id}`}
                        className="flex flex-1 items-center justify-center gap-1 border-b-2 border-transparent px-1 py-2 text-[13px] text-muted hover:text-ink aria-selected:border-accent aria-selected:font-semibold aria-selected:text-ink"
                        onClick={() => show(id)}>
                        <Icon size={15} aria-hidden />{t(label)}
                        {id === 'chat' && newMessages > 0 && <span className="text-accent-text">({newMessages})</span>}
                      </button>
                    );
                  })}
                </div>
                <IconButton label={t('tab.collapse')} testId="tab-action" onClick={() => setOpen(false)}><X size={17} /></IconButton>
              </div>
              <div className="min-h-0 flex-1 overflow-y-auto" role="tabpanel">
                {tab === 'mat' && <PlayerMatPanel key={table.handOwnerId} initialPlayerId={defaultPlayer} />}
                {tab === 'log' && <ActionLog table={table} />}
                {tab === 'sandbox' && <SandboxEditorPanel table={table} />}
                {tab === 'chat' && <div className="h-full"><ChatPanel /></div>}
              </div>
            </>
          )}
        </aside>
        <div className="table-commands pointer-events-none absolute z-20">
          {mode === 'replay' && <ReplayScrubber />}
          {drafting && <ActionWizard />}
        </div>
        {mode !== 'spectator' && <HandBar onOpenMat={() => inspect()} />}
        {renderEffects?.({ state, positionKey, mode, svgRef, suppress: editing || curtained })}
        {renderBanner?.({ state, positionKey, curtained, mode })}
      </main>
      {renderGameMenu
        ? renderGameMenu({ open: menuOpen, onClose: closeMenu, table })
        : menuOpen && <TableMenu table={table} onClose={closeMenu} />}
      <PhysicalMatModal open={matModalOpen} onClose={() => setMatModalOpen(false)} initialPlayerId={inspected ?? defaultPlayer} />
      <ScoreBreakdownModal table={table} />
      <HotseatCurtain table={table} />
    </ActionFlowProvider>
  );
}
