import * as React from 'react'
import {
  InlineRenderer,
  READER_FONT_SIZE_CLASSES,
  RecallText,
  parseInline,
  useReader,
} from '@jp/reader'
import type { InlineNode, TokenNode } from '@jp/reader'
import { contentData } from './content/mh2ndg'
import type { VocabItem } from './content/mh2ndg/types'
import { useSearchShortcut } from './useSearchShortcut'

type Mh2ndgMode = 'chapters' | 'vocab'

function VocabExample({ example }: { example: string }) {
  const nodes = React.useMemo(() => parseInline(example), [example])
  return (
    <p className="mt-3 rounded-lg bg-stone-50 p-2.5 text-xs leading-relaxed text-stone-700 dark:bg-stone-950/70 dark:text-stone-300">
      <InlineRenderer nodes={nodes} />
    </p>
  )
}

function DictionaryPopoverCard({
  item,
  fallbackId,
  onClose,
}: {
  item: VocabItem | undefined
  fallbackId: string
  onClose: () => void
}) {
  if (!item) {
    return (
      <div className="space-y-2">
        <div className="flex items-start justify-between gap-2">
          <h3 className="text-base font-bold text-stone-950 dark:text-stone-50">{fallbackId}</h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dictionary popover"
            className="flex h-8 w-8 items-center justify-center rounded-md text-xs text-stone-500 hover:bg-stone-100 dark:text-stone-400 dark:hover:bg-stone-800"
          >
            ✕
          </button>
        </div>
        <p className="text-xs text-stone-500 dark:text-stone-400">
          Grammar or expression note in context.
        </p>
      </div>
    )
  }

  return (
    <div>
      <div className="flex items-start justify-between gap-2">
        <div>
          <span className="inline-block rounded-full bg-stone-100 px-2 py-0.5 text-[11px] font-medium text-stone-600 dark:bg-stone-800 dark:text-stone-300">
            {item.level}
          </span>
          <h3 className="mt-1.5 text-lg font-bold text-stone-950 dark:text-stone-50">
            {item.kanji}
          </h3>
          {item.kana !== item.kanji && (
            <p className="text-xs text-stone-500 dark:text-stone-400">{item.kana}</p>
          )}
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close dictionary popover"
          className="flex h-8 w-8 items-center justify-center rounded-md text-xs text-stone-500 hover:bg-stone-100 dark:text-stone-400 dark:hover:bg-stone-800"
        >
          ✕
        </button>
      </div>
      <p className="mt-2.5 text-sm text-stone-800 dark:text-stone-200">
        <RecallText>{item.meaning}</RecallText>
      </p>
      <VocabExample example={item.example} />
    </div>
  )
}

export function Mh2ndgView() {
  const {
    preferences: { fontSize },
  } = useReader()
  const [mode, setMode] = React.useState<Mh2ndgMode>('chapters')
  const [chapterId, setChapterId] = React.useState<string>(contentData.chapters[0]!.id)
  const [query, setQuery] = React.useState('')
  const [levelFilter, setLevelFilter] = React.useState<string>('ALL')
  const searchInputRef = React.useRef<HTMLInputElement | null>(null)

  const chapters = contentData.chapters
  const activeIndex = Math.max(
    0,
    chapters.findIndex((c) => c.id === chapterId),
  )
  const activeChapter = chapters[activeIndex] ?? chapters[0]!

  const vocabItems = React.useMemo(
    () => Object.values(contentData.vocabDict),
    [],
  )
  const levels = React.useMemo(
    () => ['ALL', ...Array.from(new Set(vocabItems.map((item) => item.level)))],
    [vocabItems],
  )

  const filteredVocab = React.useMemo(() => {
    const trimmed = query.trim().toLowerCase()
    return vocabItems.filter((item) => {
      if (levelFilter !== 'ALL' && item.level !== levelFilter) {
        return false
      }
      if (!trimmed) {
        return true
      }
      return (
        item.kanji.toLowerCase().includes(trimmed) ||
        item.kana.toLowerCase().includes(trimmed) ||
        item.meaning.toLowerCase().includes(trimmed) ||
        item.example.toLowerCase().includes(trimmed)
      )
    })
  }, [vocabItems, levelFilter, query])

  const parsedParagraphs = React.useMemo(
    () =>
      activeChapter.paragraphs.map((p) => ({
        id: p.id,
        nodes: parseInline(p.text),
      })),
    [activeChapter],
  )

  const resolveTokenDisplay = React.useCallback(
    (node: TokenNode): readonly InlineNode[] | undefined => {
      if (node.hasExplicitDisplay) {
        return undefined
      }
      const vocab = contentData.vocabDict[node.id]
      if (!vocab) {
        return undefined
      }
      const kanji = vocab.kanji.replace(/^〜/, '')
      const kana = vocab.kana.replace(/^〜/, '')
      if (/[《【{]/.test(kanji)) {
        return parseInline(kanji)
      }
      if (kanji !== kana && kana) {
        return [{ type: 'ruby', base: kanji, reading: kana }]
      }
      return [{ type: 'text', content: kanji }]
    },
    [],
  )

  const renderTokenPopover = React.useCallback(
    (node: TokenNode, close: () => void) => (
      <DictionaryPopoverCard
        item={contentData.vocabDict[node.id]}
        fallbackId={node.id}
        onClose={close}
      />
    ),
    [],
  )

  const selectChapter = React.useCallback((nextId: string) => {
    setChapterId(nextId)
    window.scrollTo({ top: 0 })
  }, [])

  useSearchShortcut(searchInputRef, {
    enabled: mode === 'vocab',
    onEscape: () => setQuery(''),
  })

  const prevChapter = activeIndex > 0 ? chapters[activeIndex - 1] : undefined
  const nextChapter = activeIndex < chapters.length - 1 ? chapters[activeIndex + 1] : undefined

  return (
    <div className="mx-auto max-w-6xl px-4 py-8">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3 border-b border-stone-200 pb-4 dark:border-stone-800">
        <div>
          <span className="text-xs font-semibold tracking-wider text-stone-500 uppercase dark:text-stone-400">
            MHP2G · Game Reading Guide
          </span>
          <h1 className="mt-0.5 text-xl font-bold text-stone-950 dark:text-stone-50">
            モンスターハンターポータブル 2nd G
          </h1>
        </div>

        <div
          role="tablist"
          aria-label="MH2ndG view mode"
          className="inline-flex rounded-lg border border-stone-200 bg-white p-1 text-xs dark:border-stone-800 dark:bg-stone-900"
        >
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'chapters'}
            onClick={() => {
              setMode('chapters')
              window.scrollTo({ top: 0 })
            }}
            className={`rounded-md px-3 py-1.5 font-medium transition-colors ${
              mode === 'chapters'
                ? 'bg-stone-900 text-stone-50 dark:bg-stone-100 dark:text-stone-900'
                : 'text-stone-600 hover:bg-stone-100 dark:text-stone-400 dark:hover:bg-stone-800'
            }`}
          >
            本文 ({chapters.length}章)
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'vocab'}
            onClick={() => {
              setMode('vocab')
              window.scrollTo({ top: 0 })
            }}
            className={`rounded-md px-3 py-1.5 font-medium transition-colors ${
              mode === 'vocab'
                ? 'bg-stone-900 text-stone-50 dark:bg-stone-100 dark:text-stone-900'
                : 'text-stone-600 hover:bg-stone-100 dark:text-stone-400 dark:hover:bg-stone-800'
            }`}
          >
            語彙 ({vocabItems.length})
          </button>
        </div>
      </div>

      {mode === 'chapters' ? (
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-[260px_minmax(0,1fr)]">
          <aside className="space-y-5 lg:sticky lg:top-20 lg:max-h-[calc(100vh-6rem)] lg:overflow-y-auto">
            <nav aria-label="MH2ndG chapters" className="space-y-1 border-l border-stone-200 pl-3 text-sm dark:border-stone-800">
              {chapters.map((chapter) => (
                <button
                  key={chapter.id}
                  type="button"
                  onClick={() => selectChapter(chapter.id)}
                  className={`block w-full truncate rounded px-2 py-1 text-left transition-colors ${
                    chapter.id === activeChapter.id
                      ? 'bg-stone-200 font-semibold text-stone-950 dark:bg-stone-800 dark:text-stone-50'
                      : 'text-stone-600 hover:bg-stone-100 dark:text-stone-400 dark:hover:bg-stone-900'
                  }`}
                >
                  {chapter.title}
                </button>
              ))}
            </nav>
          </aside>

          <main className={`min-w-0 max-w-3xl space-y-6 ${READER_FONT_SIZE_CLASSES[fontSize]}`}>
            <header className="border-b border-stone-200 pb-4 dark:border-stone-800">
              <h2 className="text-2xl font-bold text-stone-950 dark:text-stone-50">
                {activeChapter.title}
              </h2>
              <p className="mt-1 text-sm font-medium text-stone-500 dark:text-stone-400">
                {activeChapter.englishTitle}
              </p>
              <p className="mt-3 rounded-lg border-l-3 border-amber-500/70 bg-amber-50/50 py-2 pr-3 pl-3.5 text-sm leading-relaxed text-stone-700 dark:border-amber-400/60 dark:bg-amber-950/20 dark:text-stone-300">
                {activeChapter.contextSummary}
              </p>
            </header>

            <div className="space-y-5 text-stone-800 dark:text-stone-200">
              {parsedParagraphs.map((paragraph) => (
                <p key={paragraph.id}>
                  <InlineRenderer
                    nodes={paragraph.nodes}
                    resolveTokenDisplay={resolveTokenDisplay}
                    renderTokenPopover={renderTokenPopover}
                  />
                </p>
              ))}
            </div>

            <footer className="flex items-center justify-between border-t border-stone-200 pt-5 text-sm dark:border-stone-800">
              {prevChapter ? (
                <button
                  type="button"
                  onClick={() => selectChapter(prevChapter.id)}
                  className="rounded-md border border-stone-300 px-3 py-1.5 font-medium text-stone-700 hover:bg-stone-100 dark:border-stone-700 dark:text-stone-300 dark:hover:bg-stone-900"
                >
                  ← {prevChapter.title}
                </button>
              ) : (
                <span />
              )}
              {nextChapter && (
                <button
                  type="button"
                  onClick={() => selectChapter(nextChapter.id)}
                  className="rounded-md border border-stone-300 px-3 py-1.5 font-medium text-stone-700 hover:bg-stone-100 dark:border-stone-700 dark:text-stone-300 dark:hover:bg-stone-900"
                >
                  {nextChapter.title} →
                </button>
              )}
            </footer>
          </main>
        </div>
      ) : (
        <section className="space-y-5">
          <div className="flex flex-wrap items-center gap-3">
            <input
              ref={searchInputRef}
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search MH2ndG vocab... (/)"
              aria-label="Search MH2ndG vocabulary"
              className="w-full max-w-sm rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 placeholder:text-stone-400 focus:border-stone-500 focus:outline-none dark:border-stone-700 dark:bg-stone-900 dark:text-stone-100"
            />
            <div className="flex flex-wrap gap-1.5">
              {levels.map((level) => (
                <button
                  key={level}
                  type="button"
                  onClick={() => setLevelFilter(level)}
                  className={`rounded-md border px-2.5 py-1 text-xs font-medium transition-colors ${
                    levelFilter === level
                      ? 'border-stone-900 bg-stone-900 text-stone-50 dark:border-stone-100 dark:bg-stone-100 dark:text-stone-900'
                      : 'border-stone-300 bg-white text-stone-700 hover:bg-stone-100 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-300 dark:hover:bg-stone-800'
                  }`}
                >
                  {level}
                </button>
              ))}
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {filteredVocab.map((item) => (
              <article
                key={item.id}
                className="flex flex-col justify-between rounded-xl border border-stone-200/90 bg-white p-4 shadow-xs dark:border-stone-800 dark:bg-stone-900/90"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="text-base font-bold text-stone-950 dark:text-stone-50">
                        {item.kanji}
                      </h3>
                      {item.kana !== item.kanji && (
                        <p className="text-xs text-stone-500 dark:text-stone-400">{item.kana}</p>
                      )}
                    </div>
                    <span className="shrink-0 rounded-full bg-stone-100 px-2 py-0.5 text-[11px] font-medium text-stone-600 dark:bg-stone-800 dark:text-stone-300">
                      {item.level}
                    </span>
                  </div>
                  <p className="mt-2.5 text-sm text-stone-800 dark:text-stone-200">
                    <RecallText>{item.meaning}</RecallText>
                  </p>
                </div>
                <VocabExample example={item.example} />
              </article>
            ))}
          </div>
        </section>
      )}
    </div>
  )
}
