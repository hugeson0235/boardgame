import { useLocale, useT } from '../../i18n';
import { useDraftStore } from '../../store/draftStore';
import { useFlow } from './ActionFlow';
import { describeSource } from './sources';

/** Appears only when a unit has several legal sources. The same sources glow on the board. */
export function ResourcePickerPopover() {
  const t = useT();
  const locale = useLocale();
  const { table, resolution } = useFlow();
  const { pick, unpick, picks, reset } = useDraftStore();
  const choice = resolution.unresolved;
  if (!choice || !table.currentId) return null;
  return (
    <div className="absolute inset-x-0 top-3 z-20 flex justify-center px-3">
      <div role="dialog" aria-label={t('res.pick', { resource: t(`res.${choice.resource}`) })} className="enter w-full max-w-sm rounded-md border border-brass bg-raised p-3 shadow-lg" data-testid="resource-picker">
        <h3 className="mb-2 font-semibold">{t('res.pick', { resource: t(`res.${choice.resource}`) })}</h3>
        <ul className="max-h-60 space-y-1.5 overflow-y-auto">
          {choice.sources.map((id) => {
            const info = describeSource(table.state, choice, id, table.currentId!, locale, t);
            return (
              <li key={id}>
                <button type="button" className="btn w-full flex-col !items-start !gap-0 text-left" data-testid={`resource-option-${id}`} onClick={() => pick(id)}>
                  <span>{info.title}</span>
                  <span className="text-[13px] font-normal text-muted">{info.detail}</span>
                </button>
              </li>
            );
          })}
        </ul>
        <div className="mt-2 flex justify-end gap-2">
          {picks.length > 0 && <button type="button" className="btn btn-quiet btn-sm" onClick={unpick}>{t('ui.previous')}</button>}
          <button type="button" className="btn btn-quiet btn-sm" onClick={reset}>{t('ui.cancel')}</button>
        </div>
      </div>
    </div>
  );
}
