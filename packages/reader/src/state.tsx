import * as React from 'react'
import type {
  FuriganaMode,
  ReaderFontSize,
  ReaderPreferences,
  ReaderTheme,
  RecallMode,
} from './schema'
import { TokenPopoverProvider } from './TokenPopover'

const DEFAULT_PREFERENCES: ReaderPreferences = {
  furiganaMode: 'on',
  recallMode: 'show',
  fontSize: 'md',
  theme: 'light',
}

interface ReaderContextValue {
  preferences: ReaderPreferences
  setFuriganaMode: (mode: FuriganaMode) => void
  setRecallMode: (mode: RecallMode) => void
  setFontSize: (size: ReaderFontSize) => void
  toggleTheme: () => void
}

const ReaderContext = React.createContext<ReaderContextValue | null>(null)

function normalizePreferences(
  rawPrefs?: Partial<ReaderPreferences>,
  fallback: ReaderPreferences = DEFAULT_PREFERENCES,
): ReaderPreferences {
  if (!rawPrefs) {
    return fallback
  }
  const furiganaMode: FuriganaMode =
    rawPrefs.furiganaMode === 'on' ||
    rawPrefs.furiganaMode === 'peek' ||
    rawPrefs.furiganaMode === 'off'
      ? rawPrefs.furiganaMode
      : fallback.furiganaMode
  const recallMode: RecallMode =
    rawPrefs.recallMode === 'show' || rawPrefs.recallMode === 'blur'
      ? rawPrefs.recallMode
      : fallback.recallMode
  const fontSize: ReaderFontSize =
    rawPrefs.fontSize === 'sm' || rawPrefs.fontSize === 'md' || rawPrefs.fontSize === 'lg'
      ? rawPrefs.fontSize
      : fallback.fontSize
  const theme: ReaderTheme =
    rawPrefs.theme === 'light' || rawPrefs.theme === 'dark' ? rawPrefs.theme : fallback.theme
  return { furiganaMode, recallMode, fontSize, theme }
}

function readStoredPreferences(
  initial?: Partial<ReaderPreferences>,
  storageKey?: string,
): ReaderPreferences {
  const base = normalizePreferences(initial, DEFAULT_PREFERENCES)
  if (!storageKey) {
    return base
  }
  try {
    const raw = window.localStorage.getItem(storageKey)
    if (!raw) {
      return base
    }
    const parsed = JSON.parse(raw) as Partial<ReaderPreferences>
    return normalizePreferences(parsed, base)
  } catch {
    return base
  }
}

function persistPreferences(preferences: ReaderPreferences, storageKey?: string): void {
  if (!storageKey) {
    return
  }
  try {
    window.localStorage.setItem(storageKey, JSON.stringify(preferences))
  } catch {
    // Ignore storage errors in restricted browsing contexts.
  }
}

export interface ReaderProviderProps {
  children: React.ReactNode
  initialPreferences?: Partial<ReaderPreferences>
  storageKey?: string
}

export function ReaderProvider({ children, initialPreferences, storageKey }: ReaderProviderProps) {
  const [preferences, setPreferences] = React.useState<ReaderPreferences>(() =>
    readStoredPreferences(initialPreferences, storageKey),
  )
  const hasMountedRef = React.useRef(false)

  React.useEffect(() => {
    if (!hasMountedRef.current) {
      hasMountedRef.current = true
      return
    }
    persistPreferences(preferences, storageKey)
  }, [preferences, storageKey])

  const value = React.useMemo<ReaderContextValue>(
    () => ({
      preferences,
      setFuriganaMode: (furiganaMode) => setPreferences((prev) => ({ ...prev, furiganaMode })),
      setRecallMode: (recallMode) => setPreferences((prev) => ({ ...prev, recallMode })),
      setFontSize: (fontSize) => setPreferences((prev) => ({ ...prev, fontSize })),
      toggleTheme: () =>
        setPreferences((prev) => ({
          ...prev,
          theme: prev.theme === 'light' ? 'dark' : 'light',
        })),
    }),
    [preferences],
  )

  return (
    <ReaderContext.Provider value={value}>
      <TokenPopoverProvider>{children}</TokenPopoverProvider>
    </ReaderContext.Provider>
  )
}

export function useReader(): ReaderContextValue {
  const context = React.useContext(ReaderContext)
  if (!context) {
    throw new Error('useReader must be used within a ReaderProvider')
  }
  return context
}
