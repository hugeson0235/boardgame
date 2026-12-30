import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import {
  LINK_LIMIT, TILE_DEFINITIONS, incomeLevel, type BrassPlayer, type Era, type Industry, type TileDefinition,
} from '@boardgame/game-brass-birmingham';
import { Check, Lightbulb, Plus, X } from 'lucide-react';
import { characterName, industryName, roman, tileName, useLocale, useT } from '../../i18n';
import { useDraftStore } from '../../store/draftStore';
import { IndustryIcon } from '../board/icons';
import {
  EmptySocket, EraBadge, IncomeArrow, LinkHex, LockSeal, TileCost, TileFace, TileRewards, VpHex,
} from '../board/RightIndustryDock';
import { CoinIcon } from '../board/TurnOrderTrack';
import { Medallion } from '../ui/PlayerChip';
import { useFlow } from './ActionFlow';
import { useDevelopToggle } from './ActionWizard';
import { useTileDetails } from './PlayerMatPanel';
import '../../styles/steam-hud.css';

interface Props {
  open: boolean;
  onClose(): void;
  initialPlayerId?: string;
}

function MatKey() {
  const t = useT();
  const locale = useLocale();
  return (
    <dl className="steam-key">
      <dt><span className="steam-coin">£</span></dt><dd>{t('wiz.cost')}</dd>
      <dt><VpHex value={locale === 'ko' ? '승점' : 'VP'} /></dt><dd>{t('table.vp')}</dd>
      <dt><IncomeArrow /></dt><dd>{t('table.income')}</dd>
      <dt><span className="steam-links"><LinkHex /></span></dt><dd>{t('mat.links')}</dd>
      <dt><EraBadge era="canal" /></dt><dd>{t('mat.canalOnly')}</dd>
      <dt><EraBadge era="rail" /></dt><dd>{t('mat.railOnly')}</dd>
      <dt><span className="next" /></dt><dd>{t('mat.nextTile')}</dd>
      <dt><LockSeal /></dt><dd>{locale === 'ko' ? '개발 불가' : 'Not developable'}</dd>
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
  const { industry, level } = def;
  const lit = next && (era === 'canal' ? def.canalEraBuildable : def.railEraBuildable);
  const { produced, facts, edges } = useTileDetails(def, left, lit, era);
  const glow = picked ? '#8ddcca' : 'var(--glow)';
  const ring = lit || onPick ? [`0 0 0 2px ${glow}`, `0 0 12px 2px ${glow}`] : ['0 0 0 1.5px #b9b1a0'];
  return (
    <button
      type="button" data-testid={`fullmat-${industry}-${level}`} data-left={left}
      title={facts} aria-label={facts} disabled={!onPick} aria-pressed={onPick ? picked > 0 : undefined} onClick={onPick}
      className="steam-stack"
    >
      <TileCost def={def} />
      <span className="steam-face">
        {left ? (
          <TileFace def={def} color={color} produced={produced} shadow={[...ring, ...edges, '0 7px 7px #000a'].join(', ')}>
            {left > 1 && <span className="steam-count">×{left}</span>}
            {!def.developable && <LockSeal />}
            {onPick && !picked && <span className="steam-pick"><Plus size={14} strokeWidth={3} /></span>}
            {picked > 0 && <span className="steam-pick" data-on="true"><Check size={15} strokeWidth={3} />{picked > 1 && `×${picked}`}</span>}
          </TileFace>
        ) : <EmptySocket industry={industry} />}
        <span className="steam-level" style={{ marginTop: left * 3 + 1 }}>{roman(level)}</span>
      </span>
      <TileRewards def={def} />
    </button>
  );
}

/**
 * Where each level stands in its works on a wide screen. The manufacturer climbs the left edge and
 * then runs along the top; the coal mine runs along the bottom; the rest rise from the first level.
 */
const FLOORS = ['lg:row-start-5', 'lg:row-start-4', 'lg:row-start-3', 'lg:row-start-2', 'lg:col-start-2 lg:row-start-2'];
const WHARF = [
  'lg:col-start-1 lg:row-start-4', 'lg:col-start-1 lg:row-start-3', 'lg:col-start-1 lg:row-start-2', 'lg:col-start-2 lg:row-start-2',
  'lg:col-start-3 lg:row-start-2', 'lg:col-start-4 lg:row-start-2', 'lg:col-start-5 lg:row-start-2', 'lg:col-start-6 lg:row-start-2',
];

function IndustryZone({ player, era, industry, picked, onPick }: {
  player: BrassPlayer; era: Era; industry: Industry; picked: number; onPick?: () => void;
}) {
  const locale = useLocale();
  const t = useT();
  const stack = player.mat[industry];
  const levels = TILE_DEFINITIONS.filter((def) => def.industry === industry);
  const wide = industry === 'manufacturer' || industry === 'coal';
  const places = industry === 'manufacturer' ? WHARF : industry === 'coal' ? [] : FLOORS;
  return (
    <section data-testid={`fullmat-zone-${industry}`} className={`steam-zone ${industry} ${wide ? 'wide' : ''}`}>
      <h3>
        <IndustryIcon industry={industry} size={16} />
        <span>{industryName(industry, locale)}</span>
        <small>{stack.length ? t('mat.left', { n: stack.length }) : t('mat.none')}</small>
      </h3>
      {levels.map((def, i) => {
        const next = stack[0] === def.level;
        return (
          <div key={def.level} className={places[i]}>
            <Stack
              def={def} era={era} color={player.color} next={next}
              left={stack.filter((level) => level === def.level).length}
              picked={stack.slice(0, picked).filter((level) => level === def.level).length}
              onPick={next && def.developable ? onPick : undefined}
            />
          </div>
        );
      })}
      {industry === 'pottery' && <MatKey />}
    </section>
  );
}

/** The yard the works stand in: a canal, a kiln court and the railway to the pit. */
const YardScene = () => (
  <svg className="steam-yard-scene" viewBox="0 0 1200 760" preserveAspectRatio="none" aria-hidden>
    <path d="M206 116H1200V196H1130C1080 200 1040 210 980 205 700 188 440 208 270 208 246 208 238 220 238 250V760H186V250C186 160 190 116 206 116Z" fill="#20434a" />
    <path d="M206 116H1200M1200 196H1130C1080 200 1040 210 980 205 700 188 440 208 270 208 246 208 238 220 238 250V760M186 760V250C186 160 190 116 206 116" fill="none" stroke="#8b826c" strokeWidth="5" />
    <g fill="none" stroke="#7fb3b2" strokeOpacity=".28" strokeWidth="2"><path d="M300 138h90M470 176h130M690 142h70M880 180h110M1040 140h90M212 330v70M206 470v90M216 610v60" /></g>
    <g stroke="#1b0f08" strokeWidth="2"><path d="M520 150h118l16 9-16 9H520l-10-9z" fill="#8c3c26" /><path d="M534 152h40v14h-40z" fill="#d8b46a" /><path d="M838 138h96l14 8-14 8h-96l-9-8z" fill="#2f5b46" /><path d="M850 140h30v12h-30z" fill="#e4d2a4" /></g>
    <g fill="none"><path d="M236 652C420 640 760 640 1200 646" stroke="#12100e" strokeWidth="15" /><path d="M236 652C420 640 760 640 1200 646" stroke="#7a6a52" strokeWidth="11" strokeDasharray="4 9" /><path d="M236 648C420 636 760 636 1200 642M236 656C420 644 760 644 1200 650" stroke="#c9c2b2" strokeWidth="2" /></g>
    <g stroke="#1d0f09" strokeWidth="2" opacity="0.82">
      <path d="M828 560C814 500 846 452 850 372H878C882 452 914 500 900 560Z" fill="#6f3827" /><path d="M847 390h34" stroke="#c08a5a" strokeWidth="4" /><path d="M828 500q36 10 72 0M840 452q24 7 48 0" fill="none" stroke="#4a2116" /><path d="M852 560v-26q12-16 24 0v26z" fill="#150a06" />
      <path d="M912 612C898 548 930 498 934 412H964C968 498 1000 548 986 612Z" fill="#83432e" /><path d="M931 432h36" stroke="#c08a5a" strokeWidth="4" /><path d="M912 550q37 11 74 0M924 498q25 7 50 0" fill="none" stroke="#4a2116" /><path d="M936 612v-28q13-17 26 0v28z" fill="#e8842f" />
    </g>
  </svg>
);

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

  return (
    <div role="tablist" aria-label={t('tab.mat')} className="steam-tabs-list">
      {state.players.map((p, i) => {
        const active = selected === p.id;
        const links = LINK_LIMIT - state.links.filter((link) => link.ownerId === p.id).length;
        const character = characterName(p.characterId, locale) ?? t('setup.anyCharacter');
        return (
          <button
            key={p.id} type="button" role="tab" id={`${panelId}-tab-${p.id}`} aria-selected={active} aria-controls={panelId}
            tabIndex={active ? 0 : -1} title={`${p.displayName} · ${character}`} data-testid={`fullmat-tab-${p.id}`}
            onClick={() => select(p.id)} onKeyDown={(event) => move(event, i)} className="steam-iron steam-frame steam-seat"
          >
            <Medallion color={p.color} name={p.displayName} characterId={p.characterId} size={48} />
            <span className="min-w-0 flex-1">
              <span className="who">{p.displayName}</span>
              <span className="facts">
                <span title={t('table.vp')}><VpHex />{p.vp}</span>
                <span title={t('table.money')}><CoinIcon />£{p.money}</span>
                <span title={t('table.incomeLevel')}><CoinIcon plus />{incomeLevel(p.incomeSpace)}</span>
                <span title={t('table.linksLeft', { n: links })}><LinkHex />{links}</span>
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
      ref={dialog} data-testid="physical-mat-modal" aria-label={t('tab.mat')} className="steam-iron steam-mat"
      onCancel={(event) => { event.preventDefault(); onClose(); }}
      onClick={(event) => { if (event.target === event.currentTarget) onClose(); }}
    >
      <div className="enter steam-mat-layout">
        <div className="steam-mat-side">
          <PlayerTabs selected={player.id} select={select} panelId={panelId} />
          {developing && (
            <div className="steam-iron steam-frame steam-develop" data-testid="fullmat-develop">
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
        </div>
        <div className="steam-mat-frame">
          <button type="button" data-testid="btn-close-mat-modal" onClick={onClose} aria-label={t('ui.close')} title={t('ui.close')} className="steam-close">
            <X size={20} strokeWidth={3} />
          </button>
          <header className="steam-mat-title">
            <h2>{locale === 'ko' ? t('tab.mat') : 'Industries'}</h2>
            <span className="era"><EraBadge era={state.era} />{t(`era.${state.era}`)}</span>
          </header>
          <div role="tabpanel" id={panelId} aria-labelledby={`${panelId}-tab-${player.id}`} className="steam-yard">
            <YardScene />
            <i className="steam-corner" /><i className="steam-corner" /><i className="steam-corner" /><i className="steam-corner" />
            {zone('manufacturer')}
            {zone('brewery')}
            {zone('cotton')}
            {zone('pottery')}
            {zone('iron')}
            {zone('coal')}
          </div>
        </div>
      </div>
    </dialog>
  );
}

export function PhysicalMatModal({ open, onClose, initialPlayerId }: Props) {
  return open ? <OpenMat onClose={onClose} initialPlayerId={initialPlayerId} /> : null;
}
