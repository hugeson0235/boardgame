import { useRef, type KeyboardEvent } from 'react';

/** Arrow keys for a row of which only the chosen one is a tab stop. Moving along it chooses. */
export function useRovingKeys<T>(values: readonly T[], value: T, onChange: (value: T) => void) {
  const row = useRef<HTMLDivElement>(null);
  const onKeyDown = (event: KeyboardEvent) => {
    const at = values.indexOf(value);
    const last = values.length - 1;
    const to =
      event.key === 'ArrowRight' || event.key === 'ArrowDown' ? (at === last ? 0 : at + 1)
      : event.key === 'ArrowLeft' || event.key === 'ArrowUp' ? (at === 0 ? last : at - 1)
      : event.key === 'Home' ? 0
      : event.key === 'End' ? last
      : -1;
    if (to < 0) return;
    event.preventDefault();
    onChange(values[to]!);
    (row.current?.children[to] as HTMLElement | undefined)?.focus();
  };
  return { ref: row, onKeyDown };
}

interface Props<T extends string | number> {
  label: string;
  value: T;
  options: { value: NoInfer<T>; label: string }[];
  onChange(value: NoInfer<T>): void;
  testId?: string;
}

/** One groove, equal parts, and the chosen one laid over it. */
export function Segmented<T extends string | number>({ label, value, options, onChange, testId }: Props<T>) {
  const keys = useRovingKeys(options.map((option) => option.value), value, onChange);
  return (
    <div>
      <div className="form-label" aria-hidden>{label}</div>
      <div role="radiogroup" aria-label={label} className="segmented" data-testid={testId} {...keys}>
        {options.map((option) => (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={option.value === value}
            tabIndex={option.value === value ? 0 : -1}
            data-testid={testId && `${testId}-${option.value}`}
            onClick={() => onChange(option.value)}
          >
            {option.label}
          </button>
        ))}
      </div>
    </div>
  );
}
