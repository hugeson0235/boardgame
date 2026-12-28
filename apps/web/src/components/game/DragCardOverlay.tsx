import { Check, Factory, HandCoins, Landmark, Lightbulb, Route, Search, SkipForward, type LucideIcon } from 'lucide-react';
import { locationName, tileName, useLocale, useT } from '../../i18n';
import { ACTION_KINDS, type ActionKind } from '../../lib/draft';
import { useFlow } from './ActionFlow';
import { CardFace } from './CardFace';
import type { CardDrag } from './useCardDrag';

export const ACTION_ICONS: Record<ActionKind, LucideIcon> = {
  build: Factory, network: Route, develop: Lightbulb, sell: HandCoins,
  loan: Landmark, scout: Search, pass: SkipForward,
};

export function DragCardOverlay({ drag }: { drag: CardDrag }) {
  const t = useT();
  const locale = useLocale();
  const { table } = useFlow();
  const { card, target, x, y, tilt } = drag;
  const build = target?.kind === 'build' ? target.build : null;
  const label = build
    ? `${locationName(build.locationId, locale)} · ${tileName(build.industry, build.level, locale)} ${t('action.build')}`
    : target && t(`action.${target.kind}`);
  // Offset the face to leave the slot under the pointer visible, even near the top edge.
  const left = Math.max(12, Math.min(window.innerWidth - 116, x + (x > window.innerWidth - 170 ? -132 : 26)));
  const top = Math.max(12, Math.min(window.innerHeight - 184, y - 130));
  return (
    <>
      <div className="hud-glass drop-zones" data-testid="drag-drop-zones" aria-hidden>
        {ACTION_KINDS.filter((kind) => kind !== 'build').map((kind) => {
          const Icon = ACTION_ICONS[kind];
          const legal = table.hints.actions.includes(kind);
          return (
            <span key={kind} className="brass-seal" data-drop-action={kind} aria-disabled={!legal} data-target={target?.kind === kind}>
              <Icon size={17} />{t(`action.${kind}`)}
            </span>
          );
        })}
      </div>
      <div className="drag-ghost pointer-events-none fixed top-0 left-0 z-40" data-testid="drag-card-ghost" aria-hidden
        style={{ transform: `translate3d(${left}px, ${top}px, 0)` }}>
        <div className="drag-face size-full" style={{ transform: `rotate(${tilt}deg)` }}>
          <CardFace card={card} />
        </div>
        {label && (
          <span className="drag-label" style={{ left: `clamp(${112 - left}px, 50%, ${window.innerWidth - 112 - left}px)` }}>
            <Check size={16} />{label}
          </span>
        )}
      </div>
    </>
  );
}
