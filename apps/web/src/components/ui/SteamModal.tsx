import { useEffect, useRef, type ReactNode } from 'react';
import { X } from 'lucide-react';
import { useT } from '../../i18n';
import { LedgerCorners } from './LedgerCorners';
import '../../styles/steam-hud.css';
import '../../styles/steam-bottom.css';
import '../../styles/dialogs.css';

interface Props {
  title: string;
  onClose(): void;
  children: ReactNode;
  /** Cream paper for what is read, dark iron for what is operated. */
  surface: 'parchment' | 'iron';
  width: string;
  testId: string;
}

/** A native modal dialog in the table's own frame. Its contents scroll, its corners and close button do not. */
export function SteamModal({ title, onClose, children, surface, width, testId }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const t = useT();
  useEffect(() => {
    const dialog = ref.current!;
    if (!dialog.open) dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    <dialog
      ref={ref}
      data-testid={testId}
      aria-label={title}
      className={`enter steam-modal ${surface === 'parchment' ? 'steam-ledger' : 'steam-iron steam-ironwork'}`}
      style={{ maxWidth: width }}
      onCancel={(event) => { event.preventDefault(); onClose(); }}
      onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}
    >
      <LedgerCorners />
      <button type="button" className="steam-close" aria-label={t('ui.close')} title={t('ui.close')} onClick={onClose}>
        <X size={18} strokeWidth={3} />
      </button>
      <div className="steam-modal-body">
        <h2><span aria-hidden>•</span> {title} <span aria-hidden>•</span></h2>
        {children}
      </div>
    </dialog>
  );
}
