import { useState } from 'react';
import { CHARACTERS } from '@boardgame/game-brass-birmingham';
import { assetUrl } from '../../lib/assets';
import { inkOn, playerColor } from '../../lib/colors';

const PORTRAITS = new Set(CHARACTERS.map((c) => c.id));
export const portraitUrl = (characterId: string) => assetUrl(`assets/portraits/${characterId}.webp`);

interface Props {
  color: string;
  name: string;
  characterId?: string | null | undefined;
  size?: number;
}

/**
 * A brass bezel with an inner ring in the player's color. It holds the character's portrait, or an
 * initial when there is none, so color is never the only cue.
 */
export function Medallion({ color, name, characterId, size = 28 }: Props) {
  const [broken, setBroken] = useState<string | null>(null);
  const portrait = characterId && PORTRAITS.has(characterId) && characterId !== broken ? characterId : null;
  const bezel = size >= 44 ? 3 : size >= 26 ? 2 : 1;
  return (
    <span
      aria-hidden
      className="inline-flex shrink-0 rounded-full"
      style={{
        width: size, height: size, padding: bezel,
        background: 'conic-gradient(from 210deg, var(--brass-lo), var(--brass-hi), var(--brass), var(--brass-lo), var(--brass-hi), var(--brass-lo))',
        boxShadow: size >= 26 ? '0 1px 4px var(--shadow)' : undefined,
      }}
    >
      <span
        className="display flex size-full items-center justify-center overflow-hidden rounded-full leading-none"
        style={{
          border: `${size >= 44 ? 3 : 2}px solid ${playerColor(color)}`,
          fontSize: size * 0.42, background: playerColor(color), color: inkOn(color),
        }}
      >
        {portrait ? (
          <img src={portraitUrl(portrait)} alt="" draggable={false} className="size-full rounded-full object-cover" onError={() => setBroken(portrait)} />
        ) : (
          // "Player 1" and "Player 2" differ only in their number.
          / (\d)$/.exec(name)?.[1] ?? [...name.trim()][0]?.toUpperCase() ?? '?'
        )}
      </span>
    </span>
  );
}
