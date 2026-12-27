import { CHARACTERS } from '@boardgame/game-brass-birmingham';
import { useLocale, useT } from '../../i18n';
import { COLOR_IDS, playerColor } from '../../lib/colors';

interface Props {
  color: string;
  characterId: string | null;
  /** Colors and characters used by other seats. */
  takenColors: string[];
  takenCharacters: string[];
  onColor(color: string): void;
  onCharacter(id: string | null): void;
  testId: string;
}

export function SeatPicker(props: Props) {
  const { color, characterId, takenColors, takenCharacters, onColor, onCharacter, testId } = props;
  const t = useT();
  const locale = useLocale();
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-2">
      <div role="radiogroup" aria-label={t('setup.color')} className="flex gap-1">
        {COLOR_IDS.map((id) => (
          <button
            key={id}
            type="button"
            role="radio"
            aria-checked={id === color}
            aria-label={t(`color.${id}`)}
            title={t(`color.${id}`)}
            disabled={takenColors.includes(id)}
            data-testid={`${testId}-color-${id}`}
            className="size-8 rounded-full border-2 border-line disabled:cursor-not-allowed disabled:opacity-25 aria-checked:border-ink aria-checked:ring-2 aria-checked:ring-accent"
            style={{ background: playerColor(id) }}
            onClick={() => onColor(id)}
          />
        ))}
      </div>
      <select
        className="field min-w-36 flex-1"
        aria-label={t('setup.character')}
        value={characterId ?? ''}
        data-testid={`${testId}-character`}
        onChange={(e) => onCharacter(e.target.value || null)}
      >
        <option value="">{t('setup.anyCharacter')}</option>
        {CHARACTERS.map((c) => (
          <option key={c.id} value={c.id} disabled={takenCharacters.includes(c.id)}>{c.name[locale]}</option>
        ))}
      </select>
    </div>
  );
}
