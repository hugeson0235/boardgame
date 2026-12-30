import { useCallback, useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import {
  ArrowLeft, Download, Eye, EyeOff, FlaskConical, LayoutGrid, MessageSquare,
  Play, ScrollText, SlidersHorizontal, X, type LucideIcon,
} from 'lucide-react';
import { type BrassState } from '@boardgame/game-brass-birmingham';
import { BoardSvg } from '../components/board/BoardSvg';
import { CardPreview } from '../components/board/CardPreview';
import { MarketDock } from '../components/board/MarketDock';
import { RightIndustryDock } from '../components/board/RightIndustryDock';
import { SteamTopBar } from '../components/board/SteamTopBar';
import type { CameraHandle } from '../components/board/usePanZoom';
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
        <SteamTopBar table={table} drawerOpen={open} onToggleDrawer={() => open ? setOpen(false) : show(tab)}
          onMenu={() => setMenuOpen(true)} onMat={() => inspect()} newMessages={newMessages}
          tacticalButtons={renderTacticalButtons?.({ table })} />
        <TurnOrderTrack state={state} currentId={table.currentId} onInspectPlayer={inspect} />
        <MarketDock coal={state.coalMarket} iron={state.ironMarket} drawerOpen={open} />
        <RightIndustryDock state={state} playerId={defaultPlayer} drawerOpen={open} onOpenMat={inspect} />
        <div className="table-notices pointer-events-none absolute z-24">
          <ConnectionNotice />
          <UndoVoteBanner />
          {renderTurnPlayback?.({ table, curtained, panTo })}
        </div>
        <div className="table-decisions pointer-events-none absolute z-24">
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
