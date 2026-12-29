import { useLayoutEffect, useRef, useState } from 'react';
import { INCOME_TRACK, incomeLevel, type BrassPlayer, type BrassState } from '@boardgame/game-brass-birmingham';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { useT } from '../../i18n';
import { inkOn, playerColor } from '../../lib/colors';

const END = 14;

function Hexagon({ player, x, y, r }: { player: BrassPlayer; x: number; y: number; r: number }) {
  const t = useT();
  const h = r * 0.87;
  return (
    <g>
      <title>{`${player.displayName}: ${t('table.vp')} ${player.vp}`}</title>
      <path d={`M${x - r} ${y}l${r / 2}-${h}h${r}l${r / 2} ${h}-${r / 2} ${h}h-${r}z`} fill={playerColor(player.color)} stroke="#0b0d10" strokeWidth="1" />
      {/* The track holds 0–99; a second lap is marked instead of leaving the board. */}
      {player.vp >= 100 && <text x={x} y={y + r * 0.35} fontSize={r} fontWeight="700" textAnchor="middle" fill={inkOn(player.color)}>+</text>}
    </g>
  );
}
function Disc({ player, x, y, r }: { player: BrassPlayer; x: number; y: number; r: number }) {
  return (
    <circle cx={x} cy={y} r={r} fill={playerColor(player.color)} stroke="#0b0d10" strokeWidth="1">
      <title>{`${player.displayName}: ${incomeLevel(player.incomeSpace)}`}</title>
    </circle>
  );
}
/** Players sharing a space fan out so that none is hidden. */
function spread(players: BrassPlayer[], position: (p: BrassPlayer) => number) {
  return players.map((player) => {
    const same = players.filter((p) => position(p) === position(player));
    return { player, space: position(player), offset: same.indexOf(player) - (same.length - 1) / 2 };
  });
}
/** Introductory scoring can end below zero, which the track does not show. */
const vpSpace = (p: BrassPlayer) => Math.max(0, p.vp) % 100;

function Compact({ players }: { players: BrassPlayer[] }) {
  // Drawn at its real width, so numerals and counters keep their shape on a phone.
  const svg = useRef<SVGSVGElement>(null);
  const [width, setWidth] = useState(600);
  useLayoutEffect(() => {
    const element = svg.current!;
    const measure = () => setWidth(Math.max(200, element.clientWidth));
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  const cell = (width - END * 2) / 100;
  const step = cell < 3.5 ? 20 : 10;
  return (
    <svg ref={svg} viewBox={`${-END} 0 ${width} 32`} className="block h-8 w-full" role="img" aria-label="0–99">
      {INCOME_TRACK.map((level, i) => (
        <rect key={i} x={i * cell} y="10" width={cell * 0.83} height="12" fill={level % 2 ? 'var(--raised)' : 'var(--line)'} />
      ))}
      {INCOME_TRACK.map((_, i) => (i % step === 0 || i === 99 ? (
        <text key={i} x={(i + 0.5) * cell} y="19.8" fontSize="11" textAnchor="middle" fill="var(--ink)">{i}</text>
      ) : null))}
      {spread(players, vpSpace).map(({ player, space, offset }) => <Hexagon key={player.id} player={player} x={(space + 0.5) * cell + offset * 7} y={6} r={5.5} />)}
      {spread(players, (p) => p.incomeSpace).map(({ player, space, offset }) => <Disc key={player.id} player={player} x={(space + 0.5) * cell + offset * 7} y={26} r={5} />)}
    </svg>
  );
}

const COLUMNS = 25;
function Expanded({ players }: { players: BrassPlayer[] }) {
  const at = (space: number) => ({ x: (space % COLUMNS) * 48, y: Math.floor(space / COLUMNS) * 46 });
  return (
    <svg viewBox={`0 0 ${COLUMNS * 48} 184`} className="block w-full" role="img" aria-label="0–99">
      {INCOME_TRACK.map((level, i) => {
        const { x, y } = at(i);
        const starts = i === 0 || INCOME_TRACK[i - 1] !== level;
        return (
          <g key={i} transform={`translate(${x} ${y})`}>
            <rect width="48" height="46" fill={level % 2 ? 'var(--raised)' : 'var(--line)'} stroke="var(--line)" />
            <text x="4" y="12" fontSize="10.5" fill="var(--muted)">{i}</text>
            {starts && <text x="44" y="12" fontSize="11" fontWeight="700" textAnchor="end" fill="var(--accent-text)">{level > 0 ? `+${level}` : level}</text>}
          </g>
        );
      })}
      {spread(players, vpSpace).map(({ player, space, offset }) => <Hexagon key={player.id} player={player} x={at(space).x + 24 + offset * 10} y={at(space).y + 21} r={7} />)}
      {spread(players, (p) => p.incomeSpace).map(({ player, space, offset }) => <Disc key={player.id} player={player} x={at(space).x + 24 + offset * 10} y={at(space).y + 37} r={6} />)}
    </svg>
  );
}

export function ProgressTrack({ state }: { state: BrassState }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const label = `${t('table.progress')}: ${t(open ? 'table.collapse' : 'table.expand')}`;
  return (
    <>
      <section className="hud-glass progress-ribbon pointer-events-auto flex items-center gap-1" data-testid="progress-track" data-expanded={open}>
        <div className="shrink-0 text-right text-[11px] leading-[0.875rem] text-muted">
          <div>{t('table.vp')} ⬢</div><div>{t('table.income')} ●</div>
        </div>
        <div className="min-w-0 flex-1"><Compact players={state.players} /></div>
        <button type="button" className="brass-tool" aria-label={label} title={label} aria-expanded={open}
          aria-controls={open ? 'progress-panel' : undefined} data-testid="progress-toggle" onClick={() => setOpen(!open)}>
          {open ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
        </button>
      </section>
      {open && (
        <div id="progress-panel" className="hud-glass progress-panel pointer-events-auto absolute left-1/2 z-30 -translate-x-1/2 overflow-x-auto rounded-lg p-2 shadow-2xl">
          <div className="min-w-[54rem]"><Expanded players={state.players} /></div>
        </div>
      )}
    </>
  );
}
