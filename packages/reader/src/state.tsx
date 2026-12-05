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
  showFurigana: true,
  furiganaMode: 'on',
  recallMode: 'show',
  fontSize: 'md',
  theme: 'light',
}

interface ReaderContextValue {
  preferences: ReaderPreferences
  setShowFurigana: (show: boolean) => void
  toggleFurigana: () => void
  setFuriganaMode: (mode: FuriganaMode) => void
  setRecallMode: (mode: RecallMode) => void
  toggleRecallMode: () => void
  setFontSize: (size: ReaderFontSize) => void
  setTheme: (theme: ReaderTheme) => void
  toggleTheme: () => void
}

const ReaderContext = React.createContext<ReaderContextValue | null>(null)

function resolveFuriganaMode(
  parsed: Partial<ReaderPreferences>,
  fallback: ReaderPreferences,
): FuriganaMode {
  if (
    parsed.furiganaMode === 'on' ||
    parsed.furiganaMode === 'peek' ||
    parsed.furiganaMode === 'off'
  ) {
    return parsed.furiganaMode
  }
  if (typeof parsed.showFurigana === 'boolean') {
    return parsed.showFurigana ? 'on' : 'off'
  }
  return fallback.furiganaMode
}

function normalizePreferences(
  rawPrefs?: Partial<ReaderPreferences>,
  fallback: ReaderPreferences = DEFAULT_PREFERENCES,
): ReaderPreferences {
  if (!rawPrefs) {
    return fallback
  }
  const furiganaMode = resolveFuriganaMode(rawPrefs, fallback)
  return {
    furiganaMode,
    showFurigana: furiganaMode !== 'off',
    recallMode:
      rawPrefs.recallMode === 'show' || rawPrefs.recallMode === 'blur'
        ? rawPrefs.recallMode
        : fallback.recallMode,
    fontSize:
      rawPrefs.fontSize === 'sm' || rawPrefs.fontSize === 'md' || rawPrefs.fontSize === 'lg'
        ? rawPrefs.fontSize
        : fallback.fontSize,
    theme:
      rawPrefs.theme === 'light' || rawPrefs.theme === 'dark' ? rawPrefs.theme : fallback.theme,
  }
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

  const updatePreferences = React.useCallback(
    (updater: (prev: ReaderPreferences) => ReaderPreferences) => {
      setPreferences(updater)
    },
    [],
  )

  const value = React.useMemo<ReaderContextValue>(
    () => ({
      preferences,
      setShowFurigana: (showFurigana) =>
        updatePreferences((prev) => ({
          ...prev,
          showFurigana,
          furiganaMode: showFurigana ? 'on' : 'off',
        })),
      toggleFurigana: () =>
        updatePreferences((prev) => {
          const nextMode: FuriganaMode = prev.furiganaMode === 'off' ? 'on' : 'off'
          return {
            ...prev,
            furiganaMode: nextMode,
            showFurigana: nextMode !== 'off',
          }
        }),
      setFuriganaMode: (furiganaMode) =>
        updatePreferences((prev) => ({
          ...prev,
          furiganaMode,
          showFurigana: furiganaMode !== 'off',
        })),
      setRecallMode: (recallMode) => updatePreferences((prev) => ({ ...prev, recallMode })),
      toggleRecallMode: () =>
        updatePreferences((prev) => ({
          ...prev,
          recallMode: prev.recallMode === 'show' ? 'blur' : 'show',
        })),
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
