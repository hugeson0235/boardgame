import { useCallback, useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { MessageSquare, ScrollText, SlidersHorizontal, X, type LucideIcon } from 'lucide-react';
import { BUILD_LOCATIONS, type BrassState, type BuildLocationId } from '@boardgame/game-brass-birmingham';
import { BoardSvg } from '../components/board/BoardSvg';
import { CardPreview } from '../components/board/CardPreview';
import { CENTERS } from '../components/board/geometry';
import { MarketDock } from '../components/board/MarketDock';
import { RightIndustryDock } from '../components/board/RightIndustryDock';
import { SteamHoverCard, useHoverCard, type OnHover } from '../components/board/SteamHoverCard';
import { SteamTopBar } from '../components/board/SteamTopBar';
import type { CameraHandle } from '../components/board/usePanZoom';
import { TurnOrderTrack } from '../components/board/TurnOrderTrack';
import { ActionFlowProvider, useFlow } from '../components/game/ActionFlow';
import { ActionLog, type LogTools } from '../components/game/ActionLog';
import { BuildPicker } from '../components/game/ActionWizard';
import { GloucesterDevelopModal } from '../components/game/GloucesterDevelopModal';
import { HandBar } from '../components/game/HandBar';
import { HotseatCurtain } from '../components/game/HotseatCurtain';
import { PhysicalMatModal } from '../components/game/PhysicalMatModal';
import { ReplayScrubber } from '../components/game/ReplayScrubber';
import { SandboxEditorPanel } from '../components/game/SandboxEditorPanel';
import { ScoreBreakdownModal } from '../components/game/ScoreBreakdownModal';
import { ShortfallModal } from '../components/game/ShortfallModal';
import { UndoVoteBanner } from '../components/game/UndoVoteBanner';
import { ChatPanel } from '../components/ui/ChatPanel';
import { LedgerCorners } from '../components/ui/LedgerCorners';
import { useT, type StringKey } from '../i18n';
import { useDraftStore } from '../store/draftStore';
import { useGameStore, type Table, type TableMode } from '../store/gameStore';
import { useUiStore } from '../store/uiStore';

export interface PlayPageSlots {
  renderNetworkOverlay?: (ctx: { state: BrassState; playerId: string | null }) => ReactNode;
  renderAmbient?: (ctx: { state: BrassState; svgRef: RefObject<SVGSVGElement | null> }) => ReactNode;
  renderEffects?: (ctx: {
    state: BrassState; positionKey: string; mode: TableMode; svgRef: RefObject<SVGSVGElement | null>; suppress: boolean; handOwnerId: string | null;
  }) => ReactNode;
  renderBanner?: (ctx: { state: BrassState; positionKey: string; curtained: boolean; mode: TableMode }) => ReactNode;
  renderGameMenu: (ctx: { open: boolean; onClose: () => void; table: Table }) => ReactNode;
  logTools: LogTools;
}

type Tab = 'log' | 'sandbox' | 'chat';
const TABS: Record<Tab, { label: StringKey; Icon: LucideIcon }> = {
  log: { label: 'tab.log', Icon: ScrollText },
  sandbox: { label: 'tab.sandbox', Icon: SlidersHorizontal },
  chat: { label: 'tab.chat', Icon: MessageSquare },
};

function ConnectionNotice() {
  const t = useT();
  const online = useGameStore((s) => s.online);
  if (!online) return null;
  const text = online.status !== 'open' ? t('room.reconnecting') : online.room?.status === 'paused' ? t('table.paused') : null;
  return text && <p role="status" className="hud-glass rounded-lg px-4 py-1.5 text-center text-danger-text" data-testid="connection-notice">{text}</p>;
}

/** The least a finger can hit, in pixels. */
const TOUCH = 46;
const slotCount = (town: BuildLocationId) => BUILD_LOCATIONS.find((l) => l.id === town)!.slots.length;

function BoardArea({ svgRef, cameraRef, networkOverlay, onHover }: {
  svgRef: RefObject<SVGSVGElement | null>; cameraRef: RefObject<CameraHandle | null>; networkOverlay?: ReactNode; onHover: OnHover;
}) {
  const { table, marks, onSlot, onLink, onMerchant } = useFlow();
  // Under a finger the sites of a town are too close together on the whole map. The first tap brings the town nearer.
  const tapSlot = useCallback((slotId: string) => {
    const camera = cameraRef.current;
    const [town, index] = slotId.split(':') as [BuildLocationId, string];
    if (camera?.isOverview() && window.matchMedia('(pointer: coarse)').matches && slotCount(town) > 1) {
      const face = svgRef.current?.querySelector(`[data-testid="slot-${town}-${index}"]`)?.getBoundingClientRect().width ?? 0;
      if (face > 0 && face < TOUCH) {
        const [x, y] = CENTERS[town];
        return camera.closeIn({ x, y }, TOUCH / face);
      }
    }
    onSlot(slotId);
  }, [cameraRef, svgRef, onSlot]);
  return (
    <div className="absolute inset-0">
      <BoardSvg fullBleed svgRef={svgRef} cameraRef={cameraRef} networkOverlay={networkOverlay}
        state={table.state} marks={marks} onSlot={tapSlot} onLink={onLink}
        onMerchant={onMerchant} onHover={onHover} overlay={<CardPreview table={table} />} />
    </div>
  );
}

export function PlayPage({
  table, cameraRef, renderGameMenu, renderAmbient, renderEffects, renderBanner, renderNetworkOverlay, logTools,
}: { table: Table; cameraRef: RefObject<CameraHandle | null> } & PlayPageSlots) {
  const t = useT();
  const { mode, state, positionKey } = table;
  const svgRef = useRef<SVGSVGElement>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [open, setOpen] = useState(mode === 'replay');
  const [tab, setTab] = useState<Tab>('log');
  const editing = open && tab === 'sandbox';
  const [incomeOpen, setIncomeOpen] = useState(false);
  const unread = useGameStore((s) => s.online?.chat.length ?? 0);
  const [seen, setSeen] = useState(unread);
  const newMessages = open && tab === 'chat' ? 0 : Math.max(0, unread - seen);
  const tabs: Tab[] = mode === 'sandbox' ? ['log', 'sandbox'] : mode === 'online' || mode === 'spectator' ? ['log', 'chat'] : ['log'];

  const { info, onHover } = useHoverCard();
  const [inspected, setInspected] = useState<string>();
  const matModalOpen = useUiStore((s) => s.matModalOpen);
  const setMatModalOpen = useUiStore((s) => s.setMatModalOpen);
  const curtained = useGameStore((s) => s.awaitingRevealForPlayerId !== null);
  const drafting = useDraftStore((s) => !!(s.kind || s.cardId || s.draggingCardId));
  const isLocal = mode === 'hotseat' || mode === 'sandbox';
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
  // Tiles are developed on the mat, so it opens as soon as the card is settled.
  useEffect(() => useDraftStore.subscribe((now, before) => {
    if (now.kind !== 'develop' || !now.cardId || now.industries.length) return;
    if (before.kind === 'develop' && before.cardId === now.cardId) return;
    setInspected(table.currentId ?? undefined);
    setMatModalOpen(true);
  }), [table.currentId, setMatModalOpen]);
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.defaultPrevented || event.altKey) return;
      const draft = useDraftStore.getState();
      const dialog = document.querySelector('dialog[open]');
      const typing = event.target instanceof HTMLElement && event.target.closest('input, textarea, select, [contenteditable]');
      if (event.ctrlKey || event.metaKey) {
        if (event.code !== 'KeyZ' || !isLocal || typing || dialog || curtained || draft.draggingCardId !== null) return;
        event.preventDefault();
        const game = useGameStore.getState();
        if (event.shiftKey) game.redo();
        else game.undo();
        return;
      }
      if (event.repeat) return;
      if (event.key === 'Escape') {
        if (draft.draggingCardId !== null) {
          event.preventDefault();
          draft.setDraggingCard(null);
          return;
        }
        // Native dialogs, including the mat and menu, own their cancel events.
        if (matModalOpen || dialog || curtained) return;
        event.preventDefault();
        if (draft.kind || draft.cardId) draft.reset();
        else setMenuOpen((value) => !value);
        return;
      }
      if (event.code !== 'KeyM' || curtained || menuOpen || draft.draggingCardId !== null) return;
      if (typing || (dialog && !matModalOpen)) return;
      event.preventDefault();
      setInspected(undefined);
      setMatModalOpen(!matModalOpen);
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [curtained, isLocal, menuOpen, matModalOpen, setMatModalOpen]);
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
      <main className="tabletop-world relative h-dvh w-screen overflow-hidden select-none" data-testid="page-play" data-mode={mode} inert={curtained}
        // The replay's log and the editor stay open for long, so the map makes room for them. A glance at the log does not move it.
        data-side={!open ? undefined : mode === 'replay' || editing ? 'panel' : 'glance'}
        data-income-open={incomeOpen} data-mat-open={matModalOpen}>
        <BoardArea svgRef={svgRef} cameraRef={cameraRef} onHover={onHover}
          networkOverlay={renderNetworkOverlay?.({ state, playerId: table.handOwnerId ?? table.currentId })} />
        {renderAmbient?.({ state, svgRef })}
        <SteamTopBar table={table} drawerOpen={open} progressOpen={incomeOpen} onProgress={setIncomeOpen} onToggleDrawer={() => open ? setOpen(false) : show(tab)}
          onMenu={() => setMenuOpen(true)} newMessages={newMessages} />
        <TurnOrderTrack state={state} currentId={table.currentId} onInspectPlayer={inspect} onHover={onHover} />
        <MarketDock coal={state.coalMarket} iron={state.ironMarket} drawerOpen={open} onHover={onHover} />
        <RightIndustryDock state={state} playerId={defaultPlayer} drawerOpen={open} onOpenMat={inspect} />
        <div className="table-notices pointer-events-none absolute z-24">
          <ConnectionNotice />
          <UndoVoteBanner />
        </div>
        <div className="table-decisions pointer-events-none absolute z-24">
          <GloucesterDevelopModal />
          <ShortfallModal />
        </div>
        <aside className="steam-ledger reference-drawer absolute z-30 flex flex-col"
          data-testid="drawer" data-open={open} inert={!open} aria-hidden={!open} data-own-keys>
          {open && (
            <>
              <LedgerCorners />
              <button type="button" className="steam-close" aria-label={t('tab.collapse')} title={t('tab.collapse')} data-testid="tab-action"
                onClick={() => setOpen(false)}><X size={17} strokeWidth={3} /></button>
              <div className="steam-drawer-head">
                {tabs.length === 1
                  ? <h2 className="steam-drawer-title" data-testid="drawer-title">{t('table.log')}</h2>
                  : (
                    <div role="tablist" className="flex min-w-0 flex-1">
                      {tabs.map((id) => {
                        const { label, Icon } = TABS[id];
                        return (
                          <button key={id} type="button" role="tab" aria-selected={tab === id} data-testid={`tab-${id}`}
                            className="steam-drawer-tab"
                            onClick={() => show(id)}>
                            <Icon size={15} aria-hidden />{t(label)}
                            {id === 'chat' && newMessages > 0 && <span className="text-accent-text">({newMessages})</span>}
                          </button>
                        );
                      })}
                    </div>
                  )}
              </div>
              <div className="steam-drawer-page" role={tabs.length > 1 ? 'tabpanel' : undefined}>
                {tab === 'log' && <ActionLog table={table} {...logTools} onLeave={() => setOpen(false)} />}
                {tab === 'sandbox' && <SandboxEditorPanel table={table} />}
                {tab === 'chat' && <div className="h-full"><ChatPanel /></div>}
              </div>
            </>
          )}
        </aside>
        <div className="table-commands pointer-events-none absolute z-20">
          {mode === 'replay' && <ReplayScrubber logOpen={open} />}
          <BuildPicker />
        </div>
        {mode !== 'spectator' && <HandBar />}
        {renderEffects?.({ state, positionKey, mode, svgRef, suppress: editing || curtained, handOwnerId: table.handOwnerId })}
        {renderBanner?.({ state, positionKey, curtained, mode })}
      </main>
      <SteamHoverCard info={info} />
      {renderGameMenu({ open: menuOpen, onClose: closeMenu, table })}
      <PhysicalMatModal open={matModalOpen} onClose={() => setMatModalOpen(false)} initialPlayerId={inspected ?? defaultPlayer} />
      <ScoreBreakdownModal table={table} />
      <HotseatCurtain table={table} />
    </ActionFlowProvider>
  );
}
