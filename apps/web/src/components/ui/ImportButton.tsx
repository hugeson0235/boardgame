import { useRef } from 'react';
import { Upload } from 'lucide-react';
import { useT } from '../../i18n';
import { useGameStore } from '../../store/gameStore';
import { useUiStore } from '../../store/uiStore';

export function ImportButton({ className = 'btn' }: { className?: string }) {
  const t = useT();
  const input = useRef<HTMLInputElement>(null);
  const { toast, navigate } = useUiStore();

  async function read(file: File) {
    try {
      useGameStore.getState().importFile(await file.text());
      navigate({ view: useGameStore.getState().local?.mode === 'replay' ? 'replay' : 'play' });
      toast(t('table.imported'));
    } catch (err) {
      toast(t('table.importFailed', { why: (err as Error).message }), 'error');
    }
  }
  return (
    <>
      <button type="button" className={className} data-testid="btn-import-json" onClick={() => input.current?.click()}>
        <Upload size={15} />{t('hub.importJson')}
      </button>
      <input
        ref={input}
        type="file"
        accept="application/json,.json"
        className="hidden"
        data-testid="input-import-json"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (file) void read(file);
        }}
      />
    </>
  );
}
