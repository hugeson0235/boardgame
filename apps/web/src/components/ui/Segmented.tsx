interface Props<T extends string | number> {
  label: string;
  value: T;
  options: { value: NoInfer<T>; label: string; hint?: string }[];
  onChange(value: NoInfer<T>): void;
  testId?: string;
}

export function Segmented<T extends string | number>({ label, value, options, onChange, testId }: Props<T>) {
  const hint = options.find((o) => o.value === value)?.hint;
  return (
    <div>
      <div className="mb-1 text-[13px] text-muted">{label}</div>
      <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-1.5" data-testid={testId}>
        {options.map((option) => (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={option.value === value}
            data-testid={testId && `${testId}-${option.value}`}
            className="btn flex-1 whitespace-nowrap"
            onClick={() => onChange(option.value)}
          >
            {option.label}
          </button>
        ))}
      </div>
      {hint && <p className="mt-1 text-[13px] text-muted">{hint}</p>}
    </div>
  );
}
