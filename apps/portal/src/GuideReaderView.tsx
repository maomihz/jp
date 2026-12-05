import * as React from 'react'
import {
  DocumentRenderer,
  InlineRenderer,
  RecallText,
  parseMarkdownDocument,
} from '@jp/reader'
import type { DocumentTocEntry } from '@jp/reader'
import type { GuideEntry } from './catalog'
import { extractGuideVocab } from './guideVocab'
import type { GuideVocabEntry } from './guideVocab'

type GuideMode = 'reader' | 'vocab'

function VocabCard({ entry }: { entry: GuideVocabEntry }) {
  const posField = entry.fields.find((f) => f.label === '品詞')
  const otherFields = entry.fields.filter((f) => f.label !== '品詞')

  return (
    <article className="flex flex-col justify-between rounded-xl border border-stone-200/90 bg-white p-5 shadow-xs transition-colors hover:border-stone-300 dark:border-stone-800 dark:bg-stone-900/90 dark:hover:border-stone-700">
      <div>
        <div className="flex flex-wrap items-start justify-between gap-2">
          <h3 className="text-lg font-bold tracking-tight text-stone-950 dark:text-stone-50">
            <InlineRenderer nodes={entry.termNodes} />
          </h3>
          {posField && (
            <span className="shrink-0 rounded-full bg-stone-100 px-2.5 py-0.5 text-[11px] font-medium text-stone-600 dark:bg-stone-800 dark:text-stone-300">
              <InlineRenderer nodes={posField.nodes} />
            </span>
          )}
        </div>

        <dl className="mt-3.5 space-y-2.5 text-sm">
          {otherFields.map((field, index) => {
            const isMeaning = field.label === '意味'
            const isExample = field.label === '作中例文'

            return (
              <div
                key={`${field.label}-${index}`}
                className={
                  isExample
                    ? 'rounded-lg bg-stone-50 p-3 dark:bg-stone-950/70'
                    : ''
                }
              >
                <dt className="text-[11px] font-semibold tracking-wider text-stone-500 uppercase dark:text-stone-400">
                  {field.label}
                </dt>
                <dd className="mt-0.5 leading-relaxed text-stone-800 dark:text-stone-200">
                  {field.nodes.length > 0 && (
                    isMeaning ? (
                      <RecallText>
                        <InlineRenderer nodes={field.nodes} />
                      </RecallText>
                    ) : (
                      <InlineRenderer nodes={field.nodes} />
                    )
                  )}
                  {field.nested && (
                    <ul className="mt-1.5 list-disc space-y-1 pl-4 text-xs text-stone-700 dark:text-stone-300">
                      {field.nested.items.map((sub, subIdx) => (
                        <li key={subIdx}>
                          {isMeaning ? (
                            <RecallText>
                              <InlineRenderer nodes={sub.content} />
                            </RecallText>
                          ) : (
                            <InlineRenderer nodes={sub.content} />
                          )}
                        </li>
                      ))}
                    </ul>
                  )}
                </dd>
              </div>
            )
          })}
        </dl>
      </div>

      <div className="mt-4 border-t border-stone-100 pt-2.5 text-[11px] text-stone-400 dark:border-stone-800/80 dark:text-stone-500">
        {entry.categoryTitle}
      </div>
    </article>
  )
}

export function GuideReaderView({ guide }: { guide: GuideEntry }) {
  const [mode, setMode] = React.useState<GuideMode>('reader')
  const [searchQuery, setSearchQuery] = React.useState('')
  const [selectedCategory, setSelectedCategory] = React.useState<string>('all')
  const [activeHeadingId, setActiveHeadingId] = React.useState<string>('')
  const [scrollProgress, setScrollProgress] = React.useState(0)
  const [showBackToTop, setShowBackToTop] = React.useState(false)
  const searchInputRef = React.useRef<HTMLInputElement>(null)

  const parsed = React.useMemo(
    () => parseMarkdownDocument(guide.markdown),
    [guide.markdown],
  )

  const tocEntries = React.useMemo(
    () => parsed.toc.filter((entry) => entry.level <= 3),
    [parsed.toc],
  )

  const chapterEntries = React.useMemo(
    () => parsed.toc.filter((entry) => entry.level === 2 && entry.title.includes('第')),
    [parsed.toc],
  )

  const vocabEntries = React.useMemo(() => extractGuideVocab(parsed), [parsed])

  const vocabCategories = React.useMemo(() => {
    const map = new Map<string, string>()
    for (const entry of vocabEntries) {
      if (entry.categoryId && !map.has(entry.categoryId)) {
        map.set(entry.categoryId, entry.categoryTitle)
      }
    }
    return Array.from(map.entries()).map(([id, title]) => ({ id, title }))
  }, [vocabEntries])

  const normalizedQuery = searchQuery.trim().toLowerCase()

  const filteredToc = React.useMemo<DocumentTocEntry[]>(() => {
    if (!normalizedQuery) {
      return tocEntries
    }
    return parsed.toc.filter(
      (entry) =>
        entry.level <= 4 &&
        entry.title.toLowerCase().includes(normalizedQuery),
    )
  }, [normalizedQuery, parsed.toc, tocEntries])

  const filteredVocab = React.useMemo(() => {
    return vocabEntries.filter((entry) => {
      if (selectedCategory !== 'all' && entry.categoryId !== selectedCategory) {
        return false
      }
      if (!normalizedQuery) {
        return true
      }
      return entry.searchableText.includes(normalizedQuery)
    })
  }, [vocabEntries, selectedCategory, normalizedQuery])

  const selectMode = React.useCallback((nextMode: GuideMode) => {
    setMode(nextMode)
    window.scrollTo({ top: 0 })
  }, [])

  React.useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      const target = document.activeElement as HTMLElement | null
      const isEditing =
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.tagName === 'SELECT' ||
        Boolean(target?.isContentEditable)
      if (event.key === '/' && !isEditing) {
        event.preventDefault()
        searchInputRef.current?.focus()
      } else if (event.key === 'Escape' && document.activeElement === searchInputRef.current) {
        setSearchQuery('')
        searchInputRef.current?.blur()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [])

  React.useEffect(() => {
    const handleScroll = () => {
      const docHeight = document.documentElement.scrollHeight - window.innerHeight
      const progress = docHeight > 0 ? Math.min(100, Math.max(0, (window.scrollY / docHeight) * 100)) : 0
      setScrollProgress(progress)
      setShowBackToTop(window.scrollY > 480)
    }
    window.addEventListener('scroll', handleScroll, { passive: true })
    handleScroll()
    return () => window.removeEventListener('scroll', handleScroll)
  }, [mode])

  React.useEffect(() => {
    if (mode !== 'reader' || typeof IntersectionObserver === 'undefined') {
      return
    }
    const headings = tocEntries
      .map((entry) => document.getElementById(entry.id))
      .filter((el): el is HTMLElement => el !== null)

    if (headings.length === 0) {
      return
    }

    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((e) => e.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)
        if (visible[0]?.target.id) {
          setActiveHeadingId(visible[0].target.id)
        }
      },
      { rootMargin: '-80px 0px -70% 0px', threshold: 0 },
    )

    for (const heading of headings) {
      observer.observe(heading)
    }
    return () => observer.disconnect()
  }, [mode, tocEntries])

  return (
    <>
      {mode === 'reader' && (
        <div
          aria-hidden="true"
          className="fixed top-0 left-0 z-30 h-0.5 bg-amber-600 transition-[width] duration-100 dark:bg-amber-400"
          style={{ width: `${scrollProgress}%` }}
        />
      )}

      <div className="mx-auto grid max-w-6xl grid-cols-1 gap-8 px-4 py-8 lg:grid-cols-[270px_minmax(0,1fr)]">
        <aside className="space-y-4 lg:sticky lg:top-20 lg:max-h-[calc(100vh-6rem)] lg:overflow-y-auto lg:pr-2">
          <div className="rounded-xl border border-stone-200 bg-white p-3.5 shadow-xs dark:border-stone-800 dark:bg-stone-900">
            <div className="flex items-center justify-between gap-2">
              <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-900 dark:bg-amber-950 dark:text-amber-300">
                {guide.level}
              </span>
              <span className="text-[11px] text-stone-500 dark:text-stone-400">
                {vocabEntries.length} 語彙収録
              </span>
            </div>
            <p className="mt-2 text-sm font-bold text-stone-950 dark:text-stone-50">
              {guide.title}
            </p>
            <p className="mt-0.5 text-xs text-stone-500 dark:text-stone-400">
              {guide.subtitle}
            </p>

            <div className="mt-3 grid grid-cols-2 gap-1 rounded-lg bg-stone-100 p-1 text-xs dark:bg-stone-950">
              <button
                type="button"
                onClick={() => selectMode('reader')}
                aria-pressed={mode === 'reader'}
                className={`rounded-md px-2 py-1.5 font-medium transition-colors ${
                  mode === 'reader'
                    ? 'bg-white text-stone-950 shadow-xs dark:bg-stone-800 dark:text-stone-50'
                    : 'text-stone-600 hover:text-stone-900 dark:text-stone-400 dark:hover:text-stone-200'
                }`}
              >
                本文ガイド
              </button>
              <button
                type="button"
                onClick={() => selectMode('vocab')}
                aria-pressed={mode === 'vocab'}
                className={`rounded-md px-2 py-1.5 font-medium transition-colors ${
                  mode === 'vocab'
                    ? 'bg-white text-stone-950 shadow-xs dark:bg-stone-800 dark:text-stone-50'
                    : 'text-stone-600 hover:text-stone-900 dark:text-stone-400 dark:hover:text-stone-200'
                }`}
              >
                N2 語彙 ({vocabEntries.length})
              </button>
            </div>
          </div>

          <div className="relative">
            <input
              ref={searchInputRef}
              type="search"
              value={searchQuery}
              onChange={(event) => setSearchQuery(event.target.value)}
              placeholder={mode === 'reader' ? '目次・人物・語彙を検索 (/)' : '語彙・意味・例文を検索 (/)'}
              aria-label="Search reading guide"
              className="w-full rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-xs text-stone-900 placeholder:text-stone-400 focus:border-amber-500 focus:outline-none dark:border-stone-700 dark:bg-stone-900 dark:text-stone-100 dark:placeholder:text-stone-500"
            />
          </div>

          {mode === 'reader' ? (
            <div>
              <div className="mb-2 flex items-center justify-between">
                <span className="text-[11px] font-semibold tracking-wider text-stone-500 uppercase dark:text-stone-400">
                  目次 {normalizedQuery ? `(${filteredToc.length})` : ''}
                </span>
              </div>
              <nav
                aria-label="Table of contents"
                className="space-y-0.5 border-l border-stone-200 pl-3 text-sm dark:border-stone-800"
              >
                {filteredToc.length === 0 ? (
                  <p className="py-2 text-xs text-stone-500 dark:text-stone-400">
                    該当する項目がありません
                  </p>
                ) : (
                  filteredToc.map((entry) => {
                    const isActive = activeHeadingId === entry.id
                    return (
                      <a
                        key={entry.id}
                        href={`#${entry.id}`}
                        className={`block truncate rounded-r px-2 py-1 transition-colors ${
                          entry.level >= 3 ? 'pl-4 text-xs' : 'font-medium'
                        } ${
                          isActive
                            ? 'bg-amber-50 font-semibold text-amber-900 dark:bg-amber-950/50 dark:text-amber-200'
                            : 'text-stone-600 hover:bg-stone-100 hover:text-stone-950 dark:text-stone-400 dark:hover:bg-stone-900 dark:hover:text-stone-100'
                        }`}
                      >
                        {entry.title}
                      </a>
                    )
                  })
                )}
              </nav>
            </div>
          ) : (
            <div className="space-y-1.5">
              <span className="block text-[11px] font-semibold tracking-wider text-stone-500 uppercase dark:text-stone-400">
                カテゴリー
              </span>
              <button
                type="button"
                onClick={() => setSelectedCategory('all')}
                className={`block w-full truncate rounded-md px-2.5 py-1.5 text-left text-xs font-medium transition-colors ${
                  selectedCategory === 'all'
                    ? 'bg-stone-900 text-stone-50 dark:bg-stone-100 dark:text-stone-900'
                    : 'text-stone-600 hover:bg-stone-100 dark:text-stone-400 dark:hover:bg-stone-900'
                }`}
              >
                すべて ({vocabEntries.length})
              </button>
              {vocabCategories.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setSelectedCategory(cat.id)}
                  className={`block w-full truncate rounded-md px-2.5 py-1.5 text-left text-xs font-medium transition-colors ${
                    selectedCategory === cat.id
                      ? 'bg-stone-900 text-stone-50 dark:bg-stone-100 dark:text-stone-900'
                      : 'text-stone-600 hover:bg-stone-100 dark:text-stone-400 dark:hover:bg-stone-900'
                  }`}
                >
                  {cat.title}
                </button>
              ))}
            </div>
          )}
        </aside>

        <main className="min-w-0">
          {mode === 'reader' ? (
            <div className="max-w-3xl">
              {chapterEntries.length > 0 && (
                <div className="mb-6 flex flex-wrap gap-1.5 border-b border-stone-200 pb-4 dark:border-stone-800">
                  {chapterEntries.map((chapter) => (
                    <a
                      key={chapter.id}
                      href={`#${chapter.id}`}
                      className="rounded-full border border-stone-200 bg-white px-3 py-1 text-xs font-medium text-stone-700 transition-colors hover:border-amber-400 hover:text-amber-900 dark:border-stone-800 dark:bg-stone-900 dark:text-stone-300 dark:hover:border-amber-700 dark:hover:text-amber-200"
                    >
                      {chapter.title.split('：')[0]}
                    </a>
                  ))}
                </div>
              )}
              <DocumentRenderer blocks={parsed.blocks} />
            </div>
          ) : (
            <section className="space-y-5">
              <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-stone-200 pb-4 dark:border-stone-800">
                <div>
                  <h2 className="text-xl font-bold text-stone-950 dark:text-stone-50">
                    N2 重要語彙・慣用句カード
                  </h2>
                  <p className="mt-1 text-xs text-stone-500 dark:text-stone-400">
                    上部の「ふりがな: Peek」や「意味: Blur」と組み合わせて読解前の予習に使えます。
                  </p>
                </div>
                <span className="text-xs font-medium text-stone-500 dark:text-stone-400">
                  {filteredVocab.length} / {vocabEntries.length} 語
                </span>
              </div>

              {filteredVocab.length === 0 ? (
                <div className="rounded-xl border border-dashed border-stone-300 p-8 text-center text-sm text-stone-500 dark:border-stone-700 dark:text-stone-400">
                  検索条件に一致する語彙がありません。
                </div>
              ) : (
                <div className="grid gap-4 sm:grid-cols-2">
                  {filteredVocab.map((entry) => (
                    <VocabCard key={entry.id} entry={entry} />
                  ))}
                </div>
              )}
            </section>
          )}
        </main>
      </div>

      {showBackToTop && (
        <button
          type="button"
          onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
          aria-label="Scroll back to top"
          className="fixed right-6 bottom-6 z-20 rounded-full border border-stone-300 bg-white/95 px-3.5 py-2 text-xs font-semibold text-stone-800 shadow-md backdrop-blur transition-colors hover:bg-stone-100 dark:border-stone-700 dark:bg-stone-900/95 dark:text-stone-200 dark:hover:bg-stone-800"
        >
          ↑ Top
        </button>
      )}
    </>
  )
}
