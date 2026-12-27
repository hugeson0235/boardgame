import { useEffect, useRef, type ReactNode } from 'react';
import { X } from 'lucide-react';
import { useT } from '../../i18n';

interface Props {
  title: string;
  onClose(): void;
  children: ReactNode;
  width?: string;
  testId?: string;
}

/** A native modal dialog: focus is trapped, Escape closes it and the page behind is inert. */
export function Modal({ title, onClose, children, width = '30rem', testId }: Props) {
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
      className="enter m-auto max-h-[92dvh] w-[calc(100vw-2rem)] overflow-y-auto rounded-md border border-line bg-surface p-0 text-ink"
      style={{ maxWidth: width }}
      onCancel={(e) => { e.preventDefault(); onClose(); }}
      onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div className="p-5">
        <header className="mb-4 flex items-start justify-between gap-4">
          <h2 className="display text-xl">{title}</h2>
          <button type="button" className="btn btn-quiet btn-icon -mt-1 -mr-1" aria-label={t('ui.close')} onClick={onClose}>
            <X size={18} />
          </button>
        </header>
        {children}
      </div>
    </dialog>
  );
}
