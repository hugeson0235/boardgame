import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useT, type StringKey } from '../../i18n';

const WIDTH = 280;

export function RulebookTooltip({ rule }: { rule: Extract<StringKey, `rule.${string}`> }) {
  const t = useT();
  const button = useRef<HTMLButtonElement>(null);
  const [at, setAt] = useState<{ left: number; top: number; above: boolean } | null>(null);

  useEffect(() => {
    if (!at) return;
    const close = (event: Event) => {
      if (event instanceof KeyboardEvent ? event.key === 'Escape' : event.target !== button.current) setAt(null);
    };
    window.addEventListener('pointerdown', close);
    window.addEventListener('keydown', close);
    window.addEventListener('scroll', close, true);
    return () => {
      window.removeEventListener('pointerdown', close);
      window.removeEventListener('keydown', close);
      window.removeEventListener('scroll', close, true);
    };
  }, [at]);

  function toggle() {
    if (at) return setAt(null);
    const rect = button.current!.getBoundingClientRect();
    const above = rect.bottom > window.innerHeight * 0.65;
    setAt({
      left: Math.max(8, Math.min(window.innerWidth - WIDTH - 8, rect.left - 12)),
      top: above ? rect.top - 6 : rect.bottom + 6,
      above,
    });
  }
  return (
    <>
      <button
        ref={button}
        type="button"
        aria-label={t('rule.open')}
        aria-expanded={at !== null}
        data-testid={`tip-${rule.slice(5)}`}
        className="inline-flex size-5 shrink-0 items-center justify-center rounded-full border border-line text-[12px] font-semibold text-muted hover:border-brass hover:text-ink"
        onClick={toggle}
      >
        ?
      </button>
      {at && createPortal(
        <div
          role="status"
          className="fixed z-50 rounded border border-brass bg-raised p-3 text-sm leading-relaxed text-ink shadow-lg"
          style={{ width: WIDTH, left: at.left, top: at.top, transform: at.above ? 'translateY(-100%)' : undefined }}
        >
          {t(rule)}
        </div>,
        document.body,
      )}
    </>
  );
}
