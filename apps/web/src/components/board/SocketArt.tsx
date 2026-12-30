import type { Industry } from '@boardgame/game-brass-birmingham';
import { IndustryCutout } from './IndustryArt';

/** Sockets and tiles are drawn on a square of this size, then set down at the size of a slot. */
export const FACE = 58;

/** The iron and the depth of a socket. The board defines them once, and every socket on the page refers to them. */
export const SocketDefs = () => (
  <>
    <linearGradient id="socket-rim" x2="1" y2="1">
      <stop offset="0" stopColor="#aaa18e" /><stop offset="0.32" stopColor="#5b564f" /><stop offset="0.6" stopColor="#3b3834" /><stop offset="1" stopColor="#35302c" />
    </linearGradient>
    <radialGradient id="socket-floor" cx="0.4" cy="0.34" r="0.85">
      <stop offset="0" stopColor="#2b2d2f" /><stop offset="0.55" stopColor="#161819" /><stop offset="1" stopColor="#0c0d0f" />
    </radialGradient>
  </>
);

/** A space printed on the board: a dark well in an iron rim, and the miniatures of what can stand there. */
export function Socket({ industries }: { industries: readonly Industry[] }) {
  const [first, second] = industries;
  return (
    <>
      <rect width={FACE} height={FACE} rx="4" fill="#08090a" />
      <rect x="1.6" y="1.6" width={FACE - 3.2} height={FACE - 3.2} rx="3" fill="url(#socket-floor)" stroke="url(#socket-rim)" strokeWidth="1.8" />
      {second ? (
        <>
          <IndustryCutout industry={first!} x={3} y={3} size={37} />
          <IndustryCutout industry={second} x={18} y={18} size={37} />
        </>
      ) : <IndustryCutout industry={first!} x={5} y={5} size={48} />}
      {/* The rim's shadow on the floor, and one glint where the lamp catches its corner. */}
      <path d={`M4 ${FACE - 5}V4H${FACE - 5}`} fill="none" stroke="#000" strokeOpacity="0.5" strokeWidth="2" />
      <path d="M1.7 15V4.6q0-2.9 2.9-2.9H15" fill="none" stroke="#efe6d0" strokeOpacity="0.72" strokeWidth="1.1" strokeLinecap="round" />
    </>
  );
}
