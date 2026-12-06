import * as React from 'react'
import {
  DocumentRenderer,
  InlineRenderer,
  RecallText,
  parseMarkdownDocument,
} from '@jp/reader'
import type { DocumentTocEntry } from '@jp/reader'
import type { GuideEntry, WorkViewProps } from './catalog'
import { SearchInput } from './components/SearchInput'
import { SegmentedControl } from './components/SegmentedControl'
import type { SegmentedOption } from './components/SegmentedControl'
import { SidebarLayout } from './components/SidebarLayout'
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
          <h2 className="text-lg font-bold tracking-tight text-stone-950 dark:text-stone-50">
            <InlineRenderer nodes={entry.termNodes} />
          </h2>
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
                <dt className="text-[11px] font-semibold tracking-wider text-stone-500 dark:text-stone-400">
                  {field.label}
                </dt>
                <dd className="mt-0.5 leading-relaxed text-stone-800 dark:text-stone-200">
                  {field.nodes.length > 0 &&
                    (isMeaning ? (
                      <RecallText>
                        <InlineRenderer nodes={field.nodes} />
                      </RecallText>
                    ) : (
                      <InlineRenderer nodes={field.nodes} />
                    ))}
                  {field.nested && (
                    <ul className="mt-1.5 list-disc space-y-1 pl-4 text-xs text-stone-700 dark:text-stone-300">
                      {field.nested.items.map((nestedItem, nestedIdx) => (
                        <li key={nestedIdx}>
                          <InlineRenderer nodes={nestedItem.content} />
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
    </article>
  )
}

export interface GuideReaderViewProps extends WorkViewProps {
  readonly guide: GuideEntry
}

export function GuideReaderView({
  guide,
  onRecallAvailabilityChange,
}: GuideReaderViewProps) {
  const [mode, setMode] = React.useState<GuideMode>('reader')
  const [searchQuery, setSearchQuery] = React.useState('')
  const [selectedCategory, setSelectedCategory] = React.useState<string>('all')
  const [activeHeadingId, setActiveHeadingId] = React.useState<string>('')
  const [scrollProgress, setScrollProgress] = React.useState(0)
  const [showBackToTop, setShowBackToTop] = React.useState(false)

  const parsed = React.useMemo(() => parseMarkdownDocument(guide.markdown), [guide.markdown])

  const tocEntries = React.useMemo<readonly DocumentTocEntry[]>(
    () => parsed.toc.filter((entry) => entry.level >= 2 && entry.level <= 3),
    [parsed.toc],
  )

  const vocabEntries = React.useMemo(() => extractGuideVocab(parsed), [parsed])
  const hasVocab = vocabEntries.length > 0

  React.useEffect(() => {
    onRecallAvailabilityChange(hasVocab && mode === 'vocab')
  }, [hasVocab, mode, onRecallAvailabilityChange])

  const vocabCategories = React.useMemo(() => {
    const map = new Map<string, string>()
    for (const entry of vocabEntries) {
      map.set(entry.categoryId, entry.categoryTitle)
    }
    return Array.from(map.entries()).map(([id, title]) => ({ id, title }))
  }, [vocabEntries])

  const normalizedQuery = searchQuery.trim().toLowerCase()

  const filteredToc = React.useMemo(() => {
    if (!normalizedQuery) {
      return tocEntries
    }
    return tocEntries.filter((entry) => entry.title.toLowerCase().includes(normalizedQuery))
  }, [tocEntries, normalizedQuery])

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
    const handleScroll = () => {
      const docHeight = document.documentElement.scrollHeight - window.innerHeight
      const progress =
        docHeight > 0 ? Math.min(100, Math.max(0, (window.scrollY / docHeight) * 100)) : 0
      setScrollProgress(progress)
      setShowBackToTop(window.scrollY > 420)
    }
    handleScroll()
    window.addEventListener('scroll', handleScroll, { passive: true })
    return () => window.removeEventListener('scroll', handleScroll)
  }, [])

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

  const modeOptions = React.useMemo<readonly SegmentedOption<GuideMode>[]>(
    () => [
      { value: 'reader', label: '本文ガイド' },
      { value: 'vocab', label: `語彙 (${vocabEntries.length})` },
    ],
    [vocabEntries.length],
  )

  const sidebarHeader = (
    <div className="space-y-3">
      <div className="rounded-xl border border-stone-200 bg-white p-3.5 shadow-xs dark:border-stone-800 dark:bg-stone-900">
        <div className="flex items-center justify-between gap-2">
          <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-900 dark:bg-amber-950 dark:text-amber-300">
            {guide.level}
          </span>
          {hasVocab && (
            <span className="text-[11px] text-stone-500 dark:text-stone-400">
              {vocabEntries.length} 語彙収録
            </span>
          )}
        </div>
        <p className="mt-2 text-xs text-stone-500 dark:text-stone-400">{guide.subtitle}</p>
        {hasVocab && (
          <SegmentedControl
            value={mode}
            options={modeOptions}
            onChange={selectMode}
            ariaLabel="表示モード切替"
            variant="panel"
            className="mt-3"
          />
        )}
      </div>

      <SearchInput
        value={searchQuery}
        onChange={setSearchQuery}
        placeholder={mode === 'reader' || !hasVocab ? '目次を検索 (/)' : '語彙・意味・例文を検索 (/)'}
        ariaLabel="読書ガイド内を検索"
      />
    </div>
  )

  const sidebarNav =
    mode === 'reader' ? (
      <div>
        <div className="mb-2 flex items-center justify-between">
          <span className="text-[11px] font-semibold tracking-wider text-stone-500 dark:text-stone-400">
            目次 {normalizedQuery ? `(${filteredToc.length})` : ''}
          </span>
        </div>
        <nav
          aria-label="目次"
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
                  aria-current={isActive ? 'location' : undefined}
                  className={`block truncate rounded-r px-2 py-1 transition-colors ${
                    entry.level >= 3 ? 'pl-4 text-xs' : 'font-medium'
                  } ${
                    isActive
                      ? 'bg-amber-50 font-semibold text-amber-950 dark:bg-amber-950/50 dark:text-amber-200'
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
        <span className="block text-[11px] font-semibold tracking-wider text-stone-500 dark:text-stone-400">
          カテゴリー
        </span>
        <button
          type="button"
          onClick={() => setSelectedCategory('all')}
          aria-current={selectedCategory === 'all' ? 'page' : undefined}
          className={`block w-full truncate rounded-md px-2.5 py-1.5 text-left text-xs font-medium transition-colors ${
            selectedCategory === 'all'
              ? 'bg-amber-50 font-semibold text-amber-950 dark:bg-amber-950/50 dark:text-amber-200'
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
            aria-current={selectedCategory === cat.id ? 'page' : undefined}
            className={`block w-full truncate rounded-md px-2.5 py-1.5 text-left text-xs font-medium transition-colors ${
              selectedCategory === cat.id
                ? 'bg-amber-50 font-semibold text-amber-950 dark:bg-amber-950/50 dark:text-amber-200'
                : 'text-stone-600 hover:bg-stone-100 dark:text-stone-400 dark:hover:bg-stone-900'
            }`}
          >
            {cat.title}
          </button>
        ))}
      </div>
    )

  return (
    <>
      {mode === 'reader' && (
        <div
          aria-hidden="true"
          className="fixed top-0 left-0 z-30 h-0.5 bg-amber-600 transition-[width] duration-100 dark:bg-amber-400"
          style={{ width: `${scrollProgress}%` }}
        />
      )}

      <SidebarLayout
        sidebarHeader={sidebarHeader}
        sidebarNav={sidebarNav}
        mobileNavLabel={mode === 'reader' ? '目次を開く' : 'カテゴリーを選ぶ'}
      >
        <main className="min-w-0">
          {mode === 'reader' ? (
            <div className="max-w-3xl">
              <DocumentRenderer blocks={parsed.blocks} />
            </div>
          ) : (
            <section className="space-y-5">
              <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-stone-200 pb-4 dark:border-stone-800">
                <div>
                  <h1 className="text-xl font-bold text-stone-950 dark:text-stone-50">
                    {guide.level} 重要語彙・慣用句カード
                  </h1>
                  <p className="mt-1 text-xs text-stone-500 dark:text-stone-400">
                    上部の「ルビ：ホバー」や「意味：隠す」と組み合わせて読解前の予習に使えます。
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
      </SidebarLayout>

      {showBackToTop && (
        <button
          type="button"
          onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
          aria-label="ページ上部へ戻る"
          className="fixed right-6 bottom-6 z-20 rounded-full border border-stone-300 bg-white/95 px-3.5 py-2 text-xs font-semibold text-stone-800 shadow-md backdrop-blur transition-colors hover:bg-stone-100 dark:border-stone-700 dark:bg-stone-900/95 dark:text-stone-200 dark:hover:bg-stone-800"
        >
          ↑ 先頭へ
        </button>
      )}
    </>
  )
}
