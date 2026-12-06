export interface NavTarget {
  readonly label: string
  readonly onClick: () => void
}

export interface PrevNextNavProps {
  prev?: NavTarget
  next?: NavTarget
}

export function PrevNextNav({ prev, next }: PrevNextNavProps) {
  if (!prev && !next) {
    return null
  }

  return (
    <footer className="mt-10 flex items-center justify-between gap-3 border-t border-stone-200 pt-5 text-sm dark:border-stone-800">
      {prev ? (
        <button
          type="button"
          onClick={prev.onClick}
          className="max-w-[48%] truncate rounded-lg border border-stone-200 bg-white px-3.5 py-2 font-medium text-stone-700 transition-colors hover:border-stone-300 hover:bg-stone-50 dark:border-stone-800 dark:bg-stone-900 dark:text-stone-200 dark:hover:bg-stone-800"
        >
          ← {prev.label}
        </button>
      ) : (
        <span />
      )}
      {next && (
        <button
          type="button"
          onClick={next.onClick}
          className="max-w-[48%] truncate rounded-lg border border-stone-200 bg-white px-3.5 py-2 font-medium text-stone-700 transition-colors hover:border-stone-300 hover:bg-stone-50 dark:border-stone-800 dark:bg-stone-900 dark:text-stone-200 dark:hover:bg-stone-800"
        >
          {next.label} →
        </button>
      )}
    </footer>
  )
}
