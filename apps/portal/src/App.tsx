import * as React from 'react'
import { DocumentRenderer, parseMarkdownDocument, ReaderProvider, useReader } from '@jp/reader'
import type { ReaderFontSize } from '@jp/reader'
import { GUIDES } from './catalog'
import { CurriculumView } from './CurriculumView'

type ActiveSection = 'guide' | 'curriculum'

const FONT_SIZE_OPTIONS: readonly ReaderFontSize[] = ['sm', 'md', 'lg']

function PortalShell() {
  const [section, setSection] = React.useState<ActiveSection>('guide')
  const { preferences, toggleFurigana, setFontSize, toggleTheme } = useReader()

  React.useEffect(() => {
    document.documentElement.classList.toggle('dark', preferences.theme === 'dark')
  }, [preferences.theme])

  const activeGuide = GUIDES[0]!
  const parsed = React.useMemo(
    () => parseMarkdownDocument(activeGuide.markdown),
    [activeGuide.markdown],
  )
  const tocEntries = React.useMemo(
    () => parsed.toc.filter((entry) => entry.level <= 3),
    [parsed.toc],
  )

  return (
    <div className="min-h-screen bg-stone-50 text-stone-900 dark:bg-stone-950 dark:text-stone-100">
      <header className="sticky top-0 z-20 border-b border-stone-200 bg-stone-50/95 backdrop-blur dark:border-stone-800 dark:bg-stone-950/95">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div className="flex items-center gap-4">
            <span className="text-sm font-bold tracking-wide text-stone-900 dark:text-stone-100">
              日本語プラットフォーム
            </span>
            <nav aria-label="Primary" className="flex items-center gap-1 text-sm">
              <button
                type="button"
                onClick={() => setSection('guide')}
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
                onClick={() => setSection('curriculum')}
                className={`rounded-md px-2.5 py-1 font-medium transition-colors ${
                  section === 'curriculum'
                    ? 'bg-stone-900 text-stone-50 dark:bg-stone-100 dark:text-stone-900'
                    : 'text-stone-600 hover:bg-stone-200/70 dark:text-stone-400 dark:hover:bg-stone-800'
                }`}
              >
                N3 文法
              </button>
            </nav>
          </div>

          <div className="flex items-center gap-2 text-xs">
            <button
              type="button"
              onClick={toggleFurigana}
              aria-pressed={preferences.showFurigana}
              className={`rounded-md border px-2.5 py-1 font-medium transition-colors ${
                preferences.showFurigana
                  ? 'border-stone-900 bg-stone-900 text-stone-50 dark:border-stone-100 dark:bg-stone-100 dark:text-stone-900'
                  : 'border-stone-300 text-stone-700 hover:bg-stone-100 dark:border-stone-700 dark:text-stone-300 dark:hover:bg-stone-800'
              }`}
            >
              ふりがな {preferences.showFurigana ? 'ON' : 'OFF'}
            </button>

            <div role="group" aria-label="Font size" className="flex overflow-hidden rounded-md border border-stone-300 dark:border-stone-700">
              {FONT_SIZE_OPTIONS.map((size) => (
                <button
                  key={size}
                  type="button"
                  onClick={() => setFontSize(size)}
                  aria-pressed={preferences.fontSize === size}
                  className={`px-2 py-1 uppercase transition-colors ${
                    preferences.fontSize === size
                      ? 'bg-stone-200 font-semibold text-stone-950 dark:bg-stone-800 dark:text-stone-50'
                      : 'text-stone-600 hover:bg-stone-100 dark:text-stone-400 dark:hover:bg-stone-900'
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
              className="rounded-md border border-stone-300 px-2.5 py-1 font-medium text-stone-700 hover:bg-stone-100 dark:border-stone-700 dark:text-stone-300 dark:hover:bg-stone-800"
            >
              {preferences.theme === 'light' ? 'Dark' : 'Light'}
            </button>
          </div>
        </div>
      </header>

      {section === 'guide' ? (
        <div className="mx-auto grid max-w-6xl grid-cols-1 gap-8 px-4 py-8 lg:grid-cols-[260px_minmax(0,1fr)]">
          <aside className="lg:sticky lg:top-20 lg:max-h-[calc(100vh-6rem)] lg:overflow-y-auto">
            <div className="mb-3 flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400">
                目次
              </span>
              <span className="rounded bg-stone-200 px-1.5 py-0.5 text-[11px] font-medium text-stone-700 dark:bg-stone-800 dark:text-stone-300">
                {activeGuide.level}
              </span>
            </div>
            <nav aria-label="Table of contents" className="space-y-1 border-l border-stone-200 pl-3 text-sm dark:border-stone-800">
              {tocEntries.map((entry) => (
                <a
                  key={entry.id}
                  href={`#${entry.id}`}
                  className={`block truncate py-0.5 text-stone-600 transition-colors hover:text-stone-950 dark:text-stone-400 dark:hover:text-stone-100 ${
                    entry.level === 3 ? 'pl-3 text-xs' : 'font-medium'
                  }`}
                >
                  {entry.title}
                </a>
              ))}
            </nav>
          </aside>

          <main className="min-w-0">
            <DocumentRenderer blocks={parsed.blocks} />
          </main>
        </div>
      ) : (
        <CurriculumView />
      )}
    </div>
  )
}

export function App() {
  return (
    <ReaderProvider>
      <PortalShell />
    </ReaderProvider>
  )
}
