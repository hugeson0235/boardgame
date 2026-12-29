import { useEffect, useRef, useState, type ReactNode } from 'react';
import { CircleHelp } from 'lucide-react';
import { useLocale, useT } from '../../i18n';
import { Pips } from './BoardSvg';
import { Barrel } from './icons';

export function LegendPopover() {
  const locale = useLocale();
  const t = useT();
  const label = locale === 'ko' ? '지도 범례' : 'Map legend';
  const root = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    const dismiss = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    const keydown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      setOpen(false);
      root.current?.querySelector('button')?.focus();
    };
    document.addEventListener('pointerdown', dismiss);
    document.addEventListener('keydown', keydown);
    return () => {
      document.removeEventListener('pointerdown', dismiss);
      document.removeEventListener('keydown', keydown);
    };
  }, [open]);

  const rows: [ReactNode, string][] = [
    [<><path d="M0 0h34" stroke="var(--route-canal-bed)" strokeWidth="13" /><path d="M0 0h34" stroke="var(--route-canal)" strokeWidth="2.5" strokeDasharray="11 5" /></>, t('board.canalLink')],
    [<><path d="M0 0h34" stroke="var(--route-rail-bed)" strokeWidth="13" /><path d="M0 0h34" stroke="var(--route-rail)" strokeWidth="11" strokeDasharray="2.5 6" /><path d="M0 0h34" stroke="var(--route-rail)" strokeWidth="2.2" /></>, t('board.railLink')],
    [<Pips count={2} x={12} y={0} />, t('mat.links')],
    [<Barrel size={16} x={9} y={-10} />, t('res.beer')],
    [<path d="M6-4h20m-5-4 5 4-5 4M26 5H6m5-4-5 4 5 4" fill="none" stroke="var(--accent-text)" strokeWidth="1.8" />, t('board.coalMarket')],
  ];
  return (
    <div ref={root} onBlur={(e) => { if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) setOpen(false); }}>
      <button type="button" className="brass-tool" aria-label={label} title={label} data-testid="btn-legend"
        aria-expanded={open} aria-controls={open ? 'map-legend' : undefined} onClick={() => setOpen(!open)}>
        <CircleHelp size={18} aria-hidden />
      </button>
      {open && (
        <section id="map-legend" data-testid="legend-popover" className="hud-glass absolute top-full right-0 mt-2 w-max rounded-xl px-4 py-3">
          <h2 className="display mb-1 text-accent-text">{label}</h2>
          <ul>
            {rows.map(([mark, text]) => (
              <li key={text} className="flex items-center gap-3 py-1 text-[13px]">
                <svg viewBox="0 -11 34 22" width="34" height="22" aria-hidden>{mark}</svg>{text}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
