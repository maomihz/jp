import * as React from 'react'
import { ReaderProvider, useReader } from '@jp/reader'
import type { FuriganaMode, ReaderFontSize, RecallMode } from '@jp/reader'
import { GUIDES } from './catalog'
import { CurriculumView } from './CurriculumView'
import { GuideReaderView } from './GuideReaderView'
import { Mh2ndgView } from './Mh2ndgView'

type ActiveSection = 'guide' | 'mh2ndg' | 'curriculum'

const FONT_SIZE_OPTIONS: readonly ReaderFontSize[] = ['sm', 'md', 'lg']
const FURIGANA_OPTIONS: readonly { value: FuriganaMode; label: string; ariaLabel?: string }[] = [
  { value: 'on', label: 'On' },
  { value: 'peek', label: 'Peek' },
  { value: 'off', label: 'Off', ariaLabel: 'ふりがな OFF' },
]
const RECALL_OPTIONS: readonly { value: RecallMode; label: string }[] = [
  { value: 'show', label: 'Show' },
  { value: 'blur', label: 'Blur' },
]

function readInitialSection(): ActiveSection {
  if (typeof window === 'undefined') {
    return 'guide'
  }
  const view = new URLSearchParams(window.location.search).get('view')
  if (view === 'curriculum' || view === 'mh2ndg') {
    return view
  }
  return 'guide'
}

function PortalShell() {
  const [section, setSection] = React.useState<ActiveSection>(readInitialSection)
  const { preferences, setFuriganaMode, setRecallMode, setFontSize, toggleTheme } = useReader()

  const selectSection = React.useCallback((next: ActiveSection) => {
    setSection(next)
    const url = new URL(window.location.href)
    if (next === 'guide') {
      url.searchParams.delete('view')
    } else {
      url.searchParams.set('view', next)
      url.hash = ''
    }
    window.history.replaceState(null, '', url)
    window.scrollTo({ top: 0 })
  }, [])

  React.useEffect(() => {
    document.documentElement.classList.toggle('dark', preferences.theme === 'dark')
  }, [preferences.theme])

  const activeGuide = GUIDES[0]!

  return (
    <div className="min-h-screen bg-[#faf8f5] text-stone-900 dark:bg-stone-950 dark:text-stone-100">
      <header className="sticky top-0 z-20 border-b border-stone-200/90 bg-[#faf8f5]/95 backdrop-blur dark:border-stone-800 dark:bg-stone-950/95">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div className="flex flex-wrap items-center gap-4">
            <span className="text-sm font-bold tracking-wide text-stone-950 dark:text-stone-50">
              日本語プラットフォーム
            </span>
            <nav aria-label="Primary" className="flex items-center gap-1 text-sm">
              <button
                type="button"
                onClick={() => selectSection('guide')}
                className={`rounded-md px-2.5 py-1 font-medium transition-colors ${
                  section === 'guide'
                    ? 'bg-stone-900 text-stone-50 dark:bg-stone-100 dark:text-stone-900'
                    : 'text-stone-600 hover:bg-stone-200/70 dark:text-stone-400 dark:hover:bg-stone-800'
                }`}
              >
                読書ガイド
              </button>
              <button
                type="button"
                onClick={() => selectSection('mh2ndg')}
                className={`rounded-md px-2.5 py-1 font-medium transition-colors ${
                  section === 'mh2ndg'
                    ? 'bg-stone-900 text-stone-50 dark:bg-stone-100 dark:text-stone-900'
                    : 'text-stone-600 hover:bg-stone-200/70 dark:text-stone-400 dark:hover:bg-stone-800'
                }`}
              >
                MH2ndG
              </button>
              <button
                type="button"
                onClick={() => selectSection('curriculum')}
                className={`rounded-md px-2.5 py-1 font-medium transition-colors ${
                  section === 'curriculum'
                    ? 'bg-stone-900 text-stone-50 dark:bg-stone-100 dark:text-stone-900'
                    : 'text-stone-600 hover:bg-stone-200/70 dark:text-stone-400 dark:hover:bg-stone-800'
                }`}
              >
                N3 文法
              </button>
              <a
                href="./renshuu-n3/"
                className="rounded-md px-2.5 py-1 font-medium text-amber-800 transition-colors hover:bg-amber-100/70 dark:text-amber-300 dark:hover:bg-amber-950/50"
              >
                Renshuu N3 ↗
              </a>
            </nav>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <div className="flex items-center gap-1.5">
              <span className="hidden text-[11px] font-medium text-stone-500 sm:inline dark:text-stone-400">
                ルビ
              </span>
              <div
                role="group"
                aria-label="Furigana mode"
                className="flex overflow-hidden rounded-md border border-stone-300 bg-white dark:border-stone-700 dark:bg-stone-900"
              >
                {FURIGANA_OPTIONS.map((option) => (
                  <button
                    key={option.value}
                    type="button"
                    aria-label={option.ariaLabel}
                    aria-pressed={preferences.furiganaMode === option.value}
                    onClick={() => setFuriganaMode(option.value)}
                    className={`px-2 py-1 font-medium transition-colors ${
                      preferences.furiganaMode === option.value
                        ? 'bg-stone-900 text-stone-50 dark:bg-stone-100 dark:text-stone-900'
                        : 'text-stone-600 hover:bg-stone-100 dark:text-stone-400 dark:hover:bg-stone-800'
                    }`}
                  >
                    {option.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center gap-1.5">
              <span className="hidden text-[11px] font-medium text-stone-500 sm:inline dark:text-stone-400">
                意味
              </span>
              <div
                role="group"
                aria-label="Recall mode"
                className="flex overflow-hidden rounded-md border border-stone-300 bg-white dark:border-stone-700 dark:bg-stone-900"
              >
                {RECALL_OPTIONS.map((option) => (
                  <button
                    key={option.value}
                    type="button"
                    aria-pressed={preferences.recallMode === option.value}
                    onClick={() => setRecallMode(option.value)}
                    className={`px-2 py-1 font-medium transition-colors ${
                      preferences.recallMode === option.value
                        ? 'bg-stone-900 text-stone-50 dark:bg-stone-100 dark:text-stone-900'
                        : 'text-stone-600 hover:bg-stone-100 dark:text-stone-400 dark:hover:bg-stone-800'
                    }`}
                  >
                    {option.label}
                  </button>
                ))}
              </div>
            </div>

            <div
              role="group"
              aria-label="Font size"
              className="flex overflow-hidden rounded-md border border-stone-300 bg-white dark:border-stone-700 dark:bg-stone-900"
            >
              {FONT_SIZE_OPTIONS.map((size) => (
                <button
                  key={size}
                  type="button"
                  onClick={() => setFontSize(size)}
                  aria-pressed={preferences.fontSize === size}
                  className={`px-2 py-1 uppercase transition-colors ${
                    preferences.fontSize === size
                      ? 'bg-stone-200 font-semibold text-stone-950 dark:bg-stone-800 dark:text-stone-50'
                      : 'text-stone-600 hover:bg-stone-100 dark:text-stone-400 dark:hover:bg-stone-800'
                  }`}
                >
                  {size}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={toggleTheme}
              aria-label="Toggle color theme"
              className="rounded-md border border-stone-300 bg-white px-2.5 py-1 font-medium text-stone-700 transition-colors hover:bg-stone-100 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-300 dark:hover:bg-stone-800"
            >
              {preferences.theme === 'light' ? 'Dark' : 'Light'}
            </button>
          </div>
        </div>
      </header>

      {section === 'guide' && <GuideReaderView guide={activeGuide} />}
      {section === 'mh2ndg' && <Mh2ndgView />}
      {section === 'curriculum' && <CurriculumView />}
    </div>
  )
}

export function App() {
  return (
    <ReaderProvider storageKey="jp-reader-preferences">
      <PortalShell />
    </ReaderProvider>
  )
}
