import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import {
  LINK_LIMIT, TILE_DEFINITIONS, incomeLevel, type BrassPlayer, type Era, type Industry, type TileDefinition,
} from '@boardgame/game-brass-birmingham';
import { ArrowUp, Check, Cog, Lightbulb, Plus, X } from 'lucide-react';
import { characterName, industryName, roman, tileName, useLocale, useT } from '../../i18n';
import { playerColor } from '../../lib/colors';
import { useDraftStore } from '../../store/draftStore';
import { Barrel, Cube, IndustryIcon } from '../board/icons';
import { Medallion } from '../ui/PlayerChip';
import { useFlow } from './ActionFlow';
import { useDevelopToggle } from './ActionWizard';
import { IndustryArt, useTileDetails } from './PlayerMatPanel';

interface Props {
  open: boolean;
  onClose(): void;
  initialPlayerId?: string;
}

function CostCoin({ cost }: { cost?: number }) {
  return (
    <span
      className="grid size-6 place-items-center rounded-full border border-[#6c4419] text-[11px] font-extrabold text-[#351e0e] shadow-[inset_0_0_0_1px_#fff0b4,0_1px_2px_var(--shadow)]"
      style={{ background: 'linear-gradient(145deg, #fff3bf, #deb164 58%, #a57030)' }}
    >
      £{cost}
    </span>
  );
}

function VictorySeal({ vp }: { vp?: number }) {
  return (
    <svg viewBox="0 0 26 24" width="26" height="24" className="drop-shadow-sm" aria-hidden>
      <path d="M1 12 7 1h12l6 11-6 11H7Z" stroke="#946327" fill="#ead4a1" strokeWidth="1.4" />
      <path d="M3 12 8 3h10l5 9-5 9H8Z" fill="#fff7e1" stroke="white" />
      <text x="13" y="16" fontSize={vp == null ? 10 : 12} textAnchor="middle" fill="#251f1b" fontWeight="800">{vp ?? 'VP'}</text>
    </svg>
  );
}

function LinkPip() {
  return <span className="size-2.5 rounded-full border border-[#d6ba78] bg-canal shadow-[inset_1px_1px_2px_#ffffff66,0_1px_1px_var(--shadow)]" />;
}

function IncomeCoin({ amount }: { amount?: number }) {
  return (
    <span className="inline-flex h-4 min-w-4 items-center justify-center whitespace-nowrap rounded-full border border-[#a57835] bg-gradient-to-b from-[#fff1b9] to-[#cf9141] text-[11px] font-extrabold text-[#402709] shadow-sm">
      {amount && `+${amount}`}<ArrowUp size={11} strokeWidth={3} aria-hidden />
    </span>
  );
}

function LockSeal() {
  const t = useT();
  return (
    <span role="img" title={t('mat.locked')} aria-label={t('mat.locked')} className="grid size-[21px] shrink-0 place-items-center rounded-full border border-[#ffdc71] bg-[#881e16] text-[#fff0a1] shadow-[0_0_7px_#ff952d]">
      <Lightbulb size={15} strokeWidth={2.6} />
    </span>
  );
}

function MatKey() {
  const t = useT();
  return (
    <dl className="hidden grid-cols-[26px_1fr] items-center justify-items-center gap-x-1.5 self-center rounded-sm border border-brass/35 bg-bg/60 p-2 text-[12px] leading-tight text-muted lg:col-start-2 lg:row-span-3 lg:row-start-2 lg:grid [&>dd]:justify-self-start [&>dt]:grid [&>dt]:h-7 [&>dt]:place-items-center">
      <dt><CostCoin /></dt><dd>{t('wiz.cost')}</dd>
      <dt><VictorySeal /></dt><dd>{t('table.vp')}</dd>
      <dt><IncomeCoin /></dt><dd>{t('table.income')}</dd>
      <dt><LinkPip /></dt><dd>{t('mat.links')}</dd>
      <dt><span className="size-4 rounded-sm border-2 border-accent shadow-[0_0_7px_var(--glow)]" /></dt><dd>{t('mat.nextTile')}</dd>
      <dt><LockSeal /></dt><dd>{t('mat.locked')}</dd>
    </dl>
  );
}

interface StackProps {
  def: TileDefinition;
  era: Era;
  color: string;
  left: number;
  next: boolean;
  picked: number;
  onPick?: () => void;
}

function Stack({ def, era, color, left, next, picked, onPick }: StackProps) {
  const t = useT();
  const { industry, level } = def;
  const lit = next && (era === 'canal' ? def.canalEraBuildable : def.railEraBuildable);
  const { only, produced, costCubes, mineral, facts, edges } = useTileDetails(def, left, lit, era);
  const glow = picked ? '#8ddcca' : 'var(--glow)';
  const ring = lit || onPick ? [`0 0 0 2px ${glow}`, `0 0 14px 2px color-mix(in srgb, ${glow} 67%, transparent)`] : [];
  return (
    <button
      type="button" data-testid={`fullmat-${industry}-${level}`} data-left={left}
      title={facts} aria-label={facts} disabled={!onPick} aria-pressed={onPick ? picked > 0 : undefined} onClick={onPick}
      className="group mx-auto flex h-[calc(var(--face)+8px)] min-h-16 w-fit items-center justify-center gap-[3px] rounded-md text-xs leading-none enabled:hover:bg-brass/15"
    >
      <span className={`flex w-[26px] flex-col items-center gap-[3px] ${left ? '' : 'opacity-50'}`}>
        <CostCoin cost={def.cost} />
        {costCubes.length > 0 && (
          <span className="flex">
            {costCubes.map((kind, i) => <Cube key={i} kind={kind} size={13} />)}
          </span>
        )}
        {only && (
          <span title={t(only)} className={`rounded-[3px_3px_8px_8px] border border-[#c1a469] px-px text-[10px] font-bold leading-[14px] whitespace-nowrap text-[#fff7de] ${def.railEraBuildable ? 'bg-[#34383e]' : 'bg-[#175864]'}`}>
            {t(def.railEraBuildable ? 'board.railLink' : 'board.canalLink')}
          </span>
        )}
      </span>
      {left ? (
        <span
          className="relative size-(--face) shrink-0 rounded-[6px] border border-[#100e0a] p-[3px] transition-transform group-enabled:group-hover:-translate-y-0.5"
          style={{
            background: `linear-gradient(145deg, #ffffff66, transparent 30%, transparent 65%, #0005), ${playerColor(color)}`,
            marginBottom: left * 3,
            boxShadow: ['inset 1px 1px 0 #fff6', 'inset -1px -1px 0 #0006', ...edges, ...ring, `1px ${3 * left + 2}px 5px var(--shadow)`].join(', '),
          }}
        >
          <span className="block size-full overflow-hidden rounded-[3px] bg-[#2c3339] ring-1 ring-black/60"><IndustryArt industry={industry} /></span>
          <span className="display absolute top-px left-px rounded-tl-[4px] rounded-br-[5px] bg-[#151617]/90 px-[3px] text-[12px] leading-[17px] text-[#ffedc2]">{roman(level)}</span>
          {(def.beerToFlip > 0 || produced > 0) && (
            <span className="absolute top-px right-px flex h-[17px] items-center rounded-tr-[4px] rounded-bl-[5px] bg-[#151617]/90 px-0.5 text-[11px] font-bold text-[#fff1d3]">
              {Array.from({ length: def.beerToFlip }, (_, i) => <Barrel key={i} size={11} />)}
              {produced > 0 && <>+{produced}{mineral ? <Cube kind={mineral} size={13} /> : <Barrel size={11} />}</>}
            </span>
          )}
          {!def.developable && <span className="absolute -bottom-1 -left-1"><LockSeal /></span>}
          {left > 1 && <span className="absolute -right-[3px] -bottom-[3px] rounded-full border border-[#ddb573] bg-[#151617] px-1 text-[11px] leading-4 font-bold text-[#fff3d8]">×{left}</span>}
          {onPick && !picked && (
            <span className="absolute -bottom-1 -left-1 rounded-full border border-[#ffeea9] bg-[#d7a547] p-px text-[#291a0b] shadow">
              <Plus size={15} strokeWidth={3} />
            </span>
          )}
          {picked > 0 && (
            <span className="absolute -bottom-1 -left-1 flex items-center rounded-full border border-[#cbffe4] bg-[#114c45] px-0.5 text-white shadow">
              <Check size={16} strokeWidth={3} />{picked > 1 && `×${picked}`}
            </span>
          )}
        </span>
      ) : (
        <span className="relative grid size-(--face) shrink-0 place-items-center rounded-[6px] border border-line bg-[var(--socket)] text-muted shadow-[inset_1px_3px_7px_var(--shadow),0_1px_0_var(--brass-lo)]">
          <IndustryIcon industry={industry} size={36} className="opacity-20" />
          <span className="display absolute text-base">{roman(level)}</span>
        </span>
      )}
      <span className={`flex w-[26px] flex-col items-center gap-[3px] ${left ? '' : 'opacity-50'}`}>
        <VictorySeal vp={def.vp} />
        <IncomeCoin amount={def.incomeAdvance} />
        <span className="flex h-2.5 gap-px">{Array.from({ length: def.linkIcons }, (_, i) => <LinkPip key={i} />)}</span>
      </span>
    </button>
  );
}

const FLOOR_ROWS = ['lg:row-start-4', 'lg:row-start-3', 'lg:row-start-2', 'lg:row-start-1', 'lg:col-start-2 lg:row-start-1'];

function IndustryZone({ player, era, industry, picked, onPick }: {
  player: BrassPlayer; era: Era; industry: Industry; picked: number; onPick?: () => void;
}) {
  const locale = useLocale();
  const t = useT();
  const stack = player.mat[industry];
  const levels = TILE_DEFINITIONS.filter((def) => def.industry === industry);
  const horizontal = industry === 'manufacturer' || industry === 'coal';
  const layout = {
    manufacturer: 'sm:grid-cols-4 lg:grid-cols-8 lg:[--face:clamp(46px,min(11.875vw_-_75px,8.5vh),66px)]',
    coal: 'sm:grid-cols-4',
    pottery: 'lg:grid-rows-4',
    vertical: 'lg:grid-cols-1 lg:grid-rows-4',
  };
  const grid = layout[horizontal || industry === 'pottery' ? industry : 'vertical'];
  return (
    <section
      data-testid={`fullmat-zone-${industry}`}
      className={`@container min-w-0 rounded-sm border border-brass/50 bg-surface/60 px-1.5 pb-2 shadow-[inset_0_0_14px_var(--shadow)] lg:[@media(max-height:800px)]:pb-1 ${horizontal ? 'col-span-full' : ''}`}
    >
      <h3 className="flex h-8 items-center justify-center gap-2 whitespace-nowrap lg:[@media(max-height:800px)]:h-7">
        <span className="h-px flex-1 bg-gradient-to-l from-brass/70 to-transparent" />
        <IndustryIcon industry={industry} size={17} className="shrink-0 text-brass" />
        <span className="display text-[15px]">{industryName(industry, locale)}</span>
        {locale === 'ko' && <span className="hidden font-display text-[10px] tracking-wider text-muted uppercase @[220px]:inline">{industryName(industry, 'en')}</span>}
        <span className="text-[11px] font-semibold text-accent-text">{stack.length ? t('mat.left', { n: stack.length }) : t('mat.none')}</span>
        <span className="h-px flex-1 bg-gradient-to-r from-brass/70 to-transparent" />
      </h3>
      <div className={`grid grid-cols-2 gap-3 ${grid}`}>
        {levels.map((def) => {
          const next = stack[0] === def.level;
          const right = horizontal || def.level === 4;
          return (
            <div key={def.level} className={`relative ${horizontal ? '' : FLOOR_ROWS[def.level - 1]}`}>
              <Stack
                def={def} era={era} color={player.color} next={next}
                left={stack.filter((level) => level === def.level).length}
                picked={stack.slice(0, picked).filter((level) => level === def.level).length}
                onPick={next && def.developable ? onPick : undefined}
              />
              {def.level < levels.length && (
                <svg
                  className={`pointer-events-none absolute hidden h-3 fill-brass drop-shadow-sm lg:block ${right ? 'top-1/2 -right-3 w-3 -translate-y-1/2' : '-top-3 left-1/2 w-4 -translate-x-1/2 -rotate-90'}`}
                  viewBox="0 0 16 12" aria-hidden
                >
                  <path d="M0 5H8L6 1 16 6 6 11 8 7H0Z" />
                </svg>
              )}
            </div>
          );
        })}
        {industry === 'pottery' && <MatKey />}
      </div>
    </section>
  );
}

function PlayerTabs({ selected, select, panelId }: { selected: string; select(id: string): void; panelId: string }) {
  const { state } = useFlow().table;
  const t = useT();
  const locale = useLocale();

  function move(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const n = state.players.length;
    const target = { ArrowLeft: (index + n - 1) % n, ArrowRight: (index + 1) % n, Home: 0, End: n - 1 }[event.key];
    if (target === undefined) return;
    event.preventDefault();
    select(state.players[target]!.id);
    event.currentTarget.parentElement?.querySelectorAll('button')[target]?.focus();
  }

  function stat(label: string, value: string | number) {
    return (
      <span className="flex items-center gap-1 @[20rem]:min-w-9 @[20rem]:flex-col @[20rem]:gap-0">
        <span className="text-muted @[20rem]:text-[11px]">{label}</span>
        <span className="font-bold @[20rem]:text-base">{value}</span>
      </span>
    );
  }

  return (
    <div role="tablist" aria-label={t('tab.mat')} className="col-span-full grid min-w-0 grid-cols-2 gap-1.5 lg:col-span-1 lg:auto-cols-fr lg:grid-flow-col lg:grid-cols-none">
      {state.players.map((p, i) => {
        const active = selected === p.id;
        const links = LINK_LIMIT - state.links.filter((link) => link.ownerId === p.id).length;
        const character = characterName(p.characterId, locale) ?? t('setup.anyCharacter');
        return (
          <button
            key={p.id} type="button" role="tab" id={`${panelId}-tab-${p.id}`} aria-selected={active} aria-controls={panelId}
            tabIndex={active ? 0 : -1} title={`${p.displayName} · ${character}`} data-testid={`fullmat-tab-${p.id}`}
            onClick={() => select(p.id)} onKeyDown={(event) => move(event, i)}
            className="@container min-w-0 rounded border border-line bg-bg/40 p-1 text-left leading-tight hover:border-brass aria-selected:border-accent aria-selected:bg-brass/15 aria-selected:shadow-[inset_0_0_0_1px_var(--brass)] sm:px-2"
          >
            <span className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-1.5 @[20rem]:flex @[20rem]:gap-x-2.5">
              <span className="@[13rem]:row-span-2"><Medallion color={p.color} name={p.displayName} characterId={p.characterId} size={44} /></span>
              <span className="min-w-0 flex-1">
                <span className="block truncate font-bold @[20rem]:text-base">{p.displayName}</span>
                <span className="block truncate text-xs text-muted">{character}</span>
              </span>
              <span className="col-span-full flex flex-wrap items-center gap-x-1.5 whitespace-nowrap text-[11px] @[13rem]:col-span-1 @[16rem]:text-xs @[20rem]:gap-x-3">
                <span className="font-bold text-accent-text @[20rem]:text-lg">£{p.money}</span>
                {stat(t('table.vp'), p.vp)}
                {stat(t('table.income'), incomeLevel(p.incomeSpace))}
                <span title={t('table.linksLeft', { n: links })}>{stat(t('mat.linkShort'), links)}</span>
              </span>
            </span>
          </button>
        );
      })}
    </div>
  );
}

function OpenMat({ onClose, initialPlayerId }: Omit<Props, 'open'>) {
  const dialog = useRef<HTMLDialogElement>(null);
  const panelId = useId();
  const t = useT();
  const locale = useLocale();
  const { table, busy } = useFlow();
  const { state, currentId, handOwnerId } = table;
  const [selectedId, select] = useState(initialPlayerId ?? handOwnerId ?? currentId);
  const player = state.players.find((p) => p.id === selectedId) ?? state.players[0]!;
  const developing = useDraftStore((s) => s.kind) === 'develop' && table.canAct && player.id === currentId && !busy;
  const { industries, canAdd, toggle } = useDevelopToggle();
  const toggleIndustry = useDraftStore((s) => s.toggleIndustry);
  const [first] = industries;
  const repeat = developing && first && industries.length === 1 && canAdd(first) ? first : undefined;

  useEffect(() => {
    const el = dialog.current!;
    el.showModal();
    return () => el.close();
  }, []);

  function zone(industry: Industry) {
    const picked = developing ? industries.filter((item) => item === industry).length : 0;
    // A second press on the stack deselects. Adding a second tile of the same industry is explicit.
    const onPick = developing && (picked || canAdd(industry))
      ? () => picked ? toggleIndustry(industry, false) : toggle(industry)
      : undefined;
    return <IndustryZone key={industry} player={player} era={state.era} industry={industry} picked={picked} onPick={onPick} />;
  }

  return (
    <dialog
      ref={dialog} data-testid="physical-mat-modal" aria-label={t('tab.mat')}
      className="enter m-auto max-h-[90vh] w-[95vw] max-w-[1160px] overflow-auto overscroll-contain rounded-lg border-[5px] border-double border-brass bg-bg p-0 text-ink shadow-[0_18px_60px_#0009] backdrop:backdrop-blur-[3px]"
      onCancel={(event) => { event.preventDefault(); onClose(); }}
      onClick={(event) => {
        if (event.target !== event.currentTarget) return;
        const { left, right, top, bottom } = event.currentTarget.getBoundingClientRect();
        if (event.clientX < left || event.clientX > right || event.clientY < top || event.clientY > bottom) onClose();
      }}
    >
      <header className="rail top-0 z-10 border-b px-2 py-1.5 lg:px-3 [@media(min-height:560px)]:sticky!">
        <div className="grid grid-cols-[1fr_auto] items-center gap-x-3 gap-y-1 lg:grid-cols-[auto_minmax(0,1fr)_auto]">
          <h2 className="flex items-center gap-2">
            <Cog size={30} strokeWidth={1.4} className="text-brass" aria-hidden />
            <span className="flex items-center gap-2 lg:block">
              <span className="display block text-lg">{t('tab.mat')}</span>
              <span className="block text-xs text-muted">{t(`era.${state.era}`)}</span>
            </span>
          </h2>
          <button type="button" data-testid="btn-close-mat-modal" onClick={onClose} aria-label={t('ui.close')} className="btn btn-icon col-start-2 row-start-1 border-brass text-accent-text lg:col-start-3">
            <X size={19} />
          </button>
          <PlayerTabs selected={player.id} select={select} panelId={panelId} />
        </div>
        {developing && (
          <div className="mt-1.5 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 rounded border border-brass bg-brass/15 px-2 py-1 text-[13px]" data-testid="fullmat-develop">
            <span className="flex items-center gap-1 font-bold text-accent-text" aria-live="polite">
              <Lightbulb size={16} />{t('action.develop')} {industries.length}/2
            </span>
            <span>{locale === 'ko' ? '개발할 산업의 가장 낮은 타일을 선택하세요. 다시 누르면 선택이 취소됩니다.' : 'Select the lowest tile of an industry to develop it. Press again to deselect.'}</span>
            {repeat && (
              <button type="button" className="btn btn-sm border-brass" data-testid="fullmat-develop-repeat" onClick={() => toggle(repeat)}>
                <Plus size={14} />{tileName(repeat, player.mat[repeat][1]!, locale)}
              </button>
            )}
          </div>
        )}
      </header>
      <div
        role="tabpanel" id={panelId} aria-labelledby={`${panelId}-tab-${player.id}`}
        className="grid grid-cols-1 gap-2 p-2 [--face:64px] sm:grid-cols-2 lg:grid-cols-[1fr_1fr_1.55fr_1fr] lg:[--face:clamp(56px,11vh_-_24px,84px)]"
        style={{
          backgroundImage: 'linear-gradient(var(--grid) 1px, transparent 1px), linear-gradient(90deg, var(--grid) 1px, transparent 1px), radial-gradient(ellipse at top, var(--raised), transparent 80%)',
          backgroundSize: '16px 16px, 16px 16px, 100% 100%',
        }}
      >
        {zone('manufacturer')}
        {zone('brewery')}
        {zone('cotton')}
        {zone('pottery')}
        {zone('iron')}
        {zone('coal')}
      </div>
    </dialog>
  );
}

export function PhysicalMatModal({ open, onClose, initialPlayerId }: Props) {
  return open ? <OpenMat onClose={onClose} initialPlayerId={initialPlayerId} /> : null;
}
