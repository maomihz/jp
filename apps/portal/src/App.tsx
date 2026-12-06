import * as React from 'react'
import { ReaderProvider, useReader } from '@jp/reader'
import type { FuriganaMode, ReaderFontSize, RecallMode } from '@jp/reader'
import { resolveWorkFromSearch } from './catalog'
import type { WorkDefinition } from './catalog'
import { SegmentedControl } from './components/SegmentedControl'
import type { SegmentedOption } from './components/SegmentedControl'
import { LibraryShelfView } from './LibraryShelfView'

const FURIGANA_OPTIONS: readonly SegmentedOption<FuriganaMode>[] = [
  { value: 'on', label: '表示' },
  { value: 'peek', label: 'ホバー' },
  { value: 'off', label: '非表示', ariaLabel: 'ルビ非表示' },
]

const RECALL_OPTIONS: readonly SegmentedOption<RecallMode>[] = [
  { value: 'show', label: '表示' },
  { value: 'blur', label: '隠す' },
]

const FONT_SIZE_OPTIONS: readonly SegmentedOption<ReaderFontSize>[] = [
  { value: 'sm', label: '小' },
  { value: 'md', label: '中' },
  { value: 'lg', label: '大' },
]

function readInitialWork(): WorkDefinition | undefined {
  if (typeof window === 'undefined') {
    return undefined
  }
  return resolveWorkFromSearch(window.location.search)
}

function WorkLoadingFallback() {
  return (
    <div className="mx-auto max-w-4xl px-4 py-16 text-center text-sm text-stone-500 dark:text-stone-400">
      読み込み中…
    </div>
  )
}

function PortalShell() {
  const [activeWork, setActiveWork] = React.useState<WorkDefinition | undefined>(readInitialWork)
  const activeWorkIdRef = React.useRef<string | undefined>(activeWork?.id)
  const [hasRecall, setHasRecall] = React.useState<boolean>(
    () => readInitialWork()?.defaultRecallAvailable ?? false,
  )
  const { preferences, setFuriganaMode, setRecallMode, setFontSize, toggleTheme } = useReader()

  React.useEffect(() => {
    activeWorkIdRef.current = activeWork?.id
  }, [activeWork?.id])

  const navigateToWork = React.useCallback((workId: string | null) => {
    const url = new URL(window.location.href)
    url.searchParams.delete('view')
    url.searchParams.delete('chapter')
    url.searchParams.delete('lesson')
    url.searchParams.delete('matrix')
    url.hash = ''
    if (workId) {
      url.searchParams.set('work', workId)
    } else {
      url.searchParams.delete('work')
    }
    window.history.pushState(null, '', url)
    const nextWork = resolveWorkFromSearch(url.search)
    setActiveWork(nextWork)
    setHasRecall(nextWork?.defaultRecallAvailable ?? false)
    window.scrollTo({ top: 0 })
  }, [])

  React.useEffect(() => {
    const handlePopState = () => {
      const nextWork = resolveWorkFromSearch(window.location.search)
      if (nextWork?.id === activeWorkIdRef.current) {
        return
      }
      setActiveWork(nextWork)
      setHasRecall(nextWork?.defaultRecallAvailable ?? false)
      window.scrollTo({ top: 0 })
    }
    window.addEventListener('popstate', handlePopState)
    return () => window.removeEventListener('popstate', handlePopState)
  }, [])

  React.useEffect(() => {
    document.documentElement.classList.toggle('dark', preferences.theme === 'dark')
  }, [preferences.theme])

  React.useEffect(() => {
    document.title = activeWork ? `${activeWork.title} — 日本語書棚` : '日本語書棚'
  }, [activeWork])

  const ActiveWorkComponent = activeWork?.component

  return (
    <div className="min-h-screen bg-[#faf8f5] text-stone-900 dark:bg-stone-950 dark:text-stone-100">
      <header className="sticky top-0 z-20 border-b border-stone-200/90 bg-[#faf8f5]/95 backdrop-blur dark:border-stone-800 dark:bg-stone-950/95">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2.5 px-4 py-2.5">
          <div className="flex min-w-0 items-center gap-2 text-sm">
            {activeWork ? (
              <>
                <a
                  href="./"
                  onClick={(event) => {
                    if (
                      !event.metaKey &&
                      !event.ctrlKey &&
                      !event.shiftKey &&
                      !event.altKey &&
                      event.button === 0
                    ) {
                      event.preventDefault()
                      navigateToWork(null)
                    }
                  }}
                  className="shrink-0 rounded-md px-2 py-1 font-medium text-stone-600 transition-colors hover:bg-stone-200/70 hover:text-stone-950 dark:text-stone-400 dark:hover:bg-stone-800 dark:hover:text-stone-50"
                >
                  ← 書棚
                </a>
                <span aria-hidden="true" className="text-stone-300 dark:text-stone-700">
                  /
                </span>
                <span className="truncate font-semibold text-stone-950 dark:text-stone-50">
                  {activeWork.title}
                </span>
              </>
            ) : (
              <span className="font-bold tracking-wide text-stone-950 dark:text-stone-50">
                日本語書棚
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            {activeWork && (
              <>
                <div className="flex items-center gap-1.5">
                  <span className="hidden text-[11px] font-medium text-stone-500 md:inline dark:text-stone-400">
                    ルビ
                  </span>
                  <SegmentedControl
                    value={preferences.furiganaMode}
                    options={FURIGANA_OPTIONS}
                    onChange={setFuriganaMode}
                    ariaLabel="ルビ表示"
                  />
                </div>

                {hasRecall && (
                  <div className="flex items-center gap-1.5">
                    <span className="hidden text-[11px] font-medium text-stone-500 md:inline dark:text-stone-400">
                      意味
                    </span>
                    <SegmentedControl
                      value={preferences.recallMode}
                      options={RECALL_OPTIONS}
                      onChange={setRecallMode}
                      ariaLabel="意味の表示"
                    />
                  </div>
                )}

                <SegmentedControl
                  value={preferences.fontSize}
                  options={FONT_SIZE_OPTIONS}
                  onChange={setFontSize}
                  ariaLabel="文字サイズ"
                />
              </>
            )}

            <button
              type="button"
              onClick={toggleTheme}
              aria-label="テーマ切替"
              className="rounded-md border border-stone-300 bg-white px-2.5 py-1 font-medium text-stone-700 transition-colors hover:bg-stone-100 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-300 dark:hover:bg-stone-800"
            >
              {preferences.theme === 'light' ? 'ダーク' : 'ライト'}
            </button>
          </div>
        </div>
      </header>

      {ActiveWorkComponent && activeWork ? (
        <React.Suspense fallback={<WorkLoadingFallback />}>
          <ActiveWorkComponent key={activeWork.id} onRecallAvailabilityChange={setHasRecall} />
        </React.Suspense>
      ) : (
        <LibraryShelfView onSelectWork={(workId) => navigateToWork(workId)} />
      )}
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
