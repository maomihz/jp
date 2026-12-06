export interface SegmentedOption<T extends string> {
  readonly value: T
  readonly label: string
  readonly ariaLabel?: string
}

export interface SegmentedControlProps<T extends string> {
  value: T
  options: readonly SegmentedOption<T>[]
  onChange: (value: T) => void
  ariaLabel: string
  variant?: 'header' | 'panel'
  className?: string
}

export function SegmentedControl<T extends string>({
  value,
  options,
  onChange,
  ariaLabel,
  variant = 'header',
  className = '',
}: SegmentedControlProps<T>) {
  if (variant === 'panel') {
    return (
      <fieldset
        aria-label={ariaLabel}
        className={`m-0 grid auto-cols-fr grid-flow-col gap-1 rounded-lg border-0 bg-stone-100 p-1 text-xs dark:bg-stone-950 ${className}`}
      >
        {options.map((option) => {
          const active = value === option.value
          return (
            <button
              key={option.value}
              type="button"
              aria-label={option.ariaLabel}
              aria-pressed={active}
              onClick={() => onChange(option.value)}
              className={`rounded-md px-2 py-1.5 font-medium transition-colors ${
                active
                  ? 'bg-white text-stone-950 shadow-xs dark:bg-stone-800 dark:text-stone-50'
                  : 'text-stone-600 hover:text-stone-900 dark:text-stone-400 dark:hover:text-stone-200'
              }`}
            >
              {option.label}
            </button>
          )
        })}
      </fieldset>
    )
  }

  return (
    <fieldset
      aria-label={ariaLabel}
      className={`m-0 flex overflow-hidden rounded-md border border-stone-300 bg-white p-0 dark:border-stone-700 dark:bg-stone-900 ${className}`}
    >
      {options.map((option) => {
        const active = value === option.value
        return (
          <button
            key={option.value}
            type="button"
            aria-label={option.ariaLabel}
            aria-pressed={active}
            onClick={() => onChange(option.value)}
            className={`px-2 py-1 font-medium transition-colors ${
              active
                ? 'bg-stone-900 text-stone-50 dark:bg-stone-100 dark:text-stone-900'
                : 'text-stone-600 hover:bg-stone-100 dark:text-stone-400 dark:hover:bg-stone-800'
            }`}
          >
            {option.label}
          </button>
        )
      })}
    </fieldset>
  )
}
