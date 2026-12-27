import { useUiStore } from '../../store/uiStore';

export function Toasts() {
  const { toasts, dismissToast } = useUiStore();
  return (
    <div className="pointer-events-none fixed inset-x-0 top-16 z-[60] flex flex-col items-center gap-2 px-4" aria-live="polite">
      {toasts.map((toast) => (
        <button
          key={toast.id}
          type="button"
          data-testid="toast"
          onClick={() => dismissToast(toast.id)}
          className={`enter pointer-events-auto max-w-lg rounded border bg-raised px-4 py-2 text-left text-sm shadow-lg ${
            toast.tone === 'error' ? 'border-rust text-danger-text' : 'border-brass text-ink'
          }`}
        >
          {toast.text}
        </button>
      ))}
    </div>
  );
}
