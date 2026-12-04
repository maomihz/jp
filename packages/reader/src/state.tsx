import * as React from 'react'
import type { ReaderFontSize, ReaderPreferences, ReaderTheme } from './schema'

const STORAGE_KEY = 'jp-reader-preferences'

const DEFAULT_PREFERENCES: ReaderPreferences = {
  showFurigana: true,
  fontSize: 'md',
  theme: 'light',
}

interface ReaderContextValue {
  preferences: ReaderPreferences
  setShowFurigana: (show: boolean) => void
  toggleFurigana: () => void
  setFontSize: (size: ReaderFontSize) => void
  setTheme: (theme: ReaderTheme) => void
  toggleTheme: () => void
}

const ReaderContext = React.createContext<ReaderContextValue | null>(null)

function readStoredPreferences(initial?: Partial<ReaderPreferences>): ReaderPreferences {
  const base: ReaderPreferences = { ...DEFAULT_PREFERENCES, ...initial }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (!raw) {
      return base
    }
    const parsed = JSON.parse(raw) as Partial<ReaderPreferences>
    return {
      showFurigana: typeof parsed.showFurigana === 'boolean' ? parsed.showFurigana : base.showFurigana,
      fontSize: parsed.fontSize === 'sm' || parsed.fontSize === 'md' || parsed.fontSize === 'lg' ? parsed.fontSize : base.fontSize,
      theme: parsed.theme === 'light' || parsed.theme === 'dark' ? parsed.theme : base.theme,
    }
  } catch {
    return base
  }
}

function persistPreferences(preferences: ReaderPreferences): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(preferences))
  } catch {
    // Ignore storage errors in restricted browsing contexts.
  }
}

export interface ReaderProviderProps {
  children: React.ReactNode
  initialPreferences?: Partial<ReaderPreferences>
}

export function ReaderProvider({ children, initialPreferences }: ReaderProviderProps) {
  const [preferences, setPreferences] = React.useState<ReaderPreferences>(() =>
    readStoredPreferences(initialPreferences),
  )

  const updatePreferences = React.useCallback(
    (updater: (prev: ReaderPreferences) => ReaderPreferences) => {
      setPreferences((prev) => {
        const next = updater(prev)
        persistPreferences(next)
        return next
      })
    },
    [],
  )

  const value = React.useMemo<ReaderContextValue>(
    () => ({
      preferences,
      setShowFurigana: (showFurigana) => updatePreferences((prev) => ({ ...prev, showFurigana })),
      toggleFurigana: () => updatePreferences((prev) => ({ ...prev, showFurigana: !prev.showFurigana })),
      setFontSize: (fontSize) => updatePreferences((prev) => ({ ...prev, fontSize })),
      setTheme: (theme) => updatePreferences((prev) => ({ ...prev, theme })),
      toggleTheme: () =>
        updatePreferences((prev) => ({
          ...prev,
          theme: prev.theme === 'light' ? 'dark' : 'light',
        })),
    }),
    [preferences, updatePreferences],
  )

  return <ReaderContext.Provider value={value}>{children}</ReaderContext.Provider>
}

export function useReader(): ReaderContextValue {
  const context = React.useContext(ReaderContext)
  if (!context) {
    throw new Error('useReader must be used within a ReaderProvider')
  }
  return context
}
