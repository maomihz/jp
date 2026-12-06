import * as React from 'react'
import { useSearchShortcut } from '../useSearchShortcut'

export interface SearchInputProps {
  value: string
  onChange: (value: string) => void
  placeholder: string
  ariaLabel: string
  shortcutEnabled?: boolean
  className?: string
}

export function SearchInput({
  value,
  onChange,
  placeholder,
  ariaLabel,
  shortcutEnabled = true,
  className = '',
}: SearchInputProps) {
  const inputRef = React.useRef<HTMLInputElement | null>(null)

  useSearchShortcut(inputRef, {
    enabled: shortcutEnabled,
    onEscape: () => onChange(''),
  })

  return (
    <div className={`relative ${className}`}>
      <input
        ref={inputRef}
        type="text"
        role="searchbox"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        aria-label={ariaLabel}
        className="w-full rounded-lg border border-stone-200 bg-white py-2 pr-8 pl-3 text-sm text-stone-900 placeholder:text-stone-400 focus:border-amber-500 focus:outline-none dark:border-stone-800 dark:bg-stone-900 dark:text-stone-100 dark:focus:border-amber-400"
      />
      {value && (
        <button
          type="button"
          onClick={() => {
            onChange('')
            inputRef.current?.focus()
          }}
          aria-label="検索をクリア"
          className="absolute top-1/2 right-2 -translate-y-1/2 rounded px-1.5 py-0.5 text-xs text-stone-400 hover:text-stone-700 dark:hover:text-stone-200"
        >
          ✕
        </button>
      )}
    </div>
  )
}
