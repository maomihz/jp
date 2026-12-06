import * as React from 'react'
import {
  DocumentRenderer,
  READER_FONT_SIZE_CLASSES,
  RecallText,
  parseInline,
  parseMarkdownDocument,
  stripAnnotations,
  useReader,
} from '@jp/reader'
import type { BlockNode, InlineNode, ListNode, TokenKind, TokenNode } from '@jp/reader'
import { WORK_CATEGORY_LABELS } from './catalog'
import type { WorkCategory, WorkViewProps } from './catalog'
import { InlineText } from './components/InlineText'
import { PrevNextNav } from './components/PrevNextNav'
import { SearchInput } from './components/SearchInput'
import { SegmentedControl } from './components/SegmentedControl'
import type { SegmentedOption } from './components/SegmentedControl'
import { SidebarLayout } from './components/SidebarLayout'

export interface DictionaryEntry {
  readonly id: string
  readonly kind: TokenKind
  readonly kanji: string
  readonly kana: string
  readonly meaning: string
  readonly level: string
  readonly pos?: string
  readonly note?: string
  readonly example?: string
}

export interface ChapterManifestEntry {
  readonly id: string
  readonly title: string
  readonly subtitle?: string
  readonly summary?: string
  readonly file: string
}

export interface WorkManifest {
  readonly id: string
  readonly category: WorkCategory
  readonly title: string
  readonly subtitle: string
  readonly badge?: string
  readonly level: string
  readonly chapters: readonly ChapterManifestEntry[]
}

export interface LoadedChapterWork {
  readonly manifest: WorkManifest
  readonly chaptersByFile: Readonly<Record<string, string>>
  readonly dictionary: Readonly<Record<string, DictionaryEntry>>
}

type ChapterWorkMode = 'chapters' | 'vocab'

const ALL_LEVEL_KEY = 'ALL'

function formatLevelLabel(level: string): string {
  return level === ALL_LEVEL_KEY ? 'すべて' : level
}

function readInitialChapterId(chapters: readonly ChapterManifestEntry[]): string {
  const fallback = chapters[0]?.id ?? ''
  if (typeof window === 'undefined') {
    return fallback
  }
  const param = new URLSearchParams(window.location.search).get('chapter')
  if (param && chapters.some((chapter) => chapter.id === param)) {
    return param
  }
  return fallback
}

function inlineNodesContainToken(nodes: readonly InlineNode[]): boolean {
  for (const node of nodes) {
    if (node.type === 'token') {
      return true
    }
    if (node.type === 'emphasis' && inlineNodesContainToken(node.children)) {
      return true
    }
  }
  return false
}

function listContainsToken(list: ListNode): boolean {
  for (const item of list.items) {
    if (inlineNodesContainToken(item.content)) {
      return true
    }
    if (item.children && listContainsToken(item.children)) {
      return true
    }
  }
  return false
}

function blocksContainToken(blocks: readonly BlockNode[]): boolean {
  for (const block of blocks) {
    switch (block.type) {
      case 'heading':
      case 'paragraph':
      case 'blockquote':
        if (inlineNodesContainToken(block.children)) {
          return true
        }
        break
      case 'list':
        if (listContainsToken(block)) {
          return true
        }
        break
      case 'table':
        if (
          block.headers.some(inlineNodesContainToken) ||
          block.rows.some((row) => row.some(inlineNodesContainToken))
        ) {
          return true
        }
        break
      case 'code':
      case 'divider':
        break
    }
  }
  return false
}

function shouldShowSeparateKana(item: DictionaryEntry): boolean {
  return !item.kanji.includes('《') && stripAnnotations(item.kanji) !== item.kana
}

function syncChapterParam(chapterId: string): void {
  if (typeof window === 'undefined') {
    return
  }
  const url = new URL(window.location.href)
  url.searchParams.set('chapter', chapterId)
  url.hash = ''
  window.history.replaceState(null, '', url)
}

function clearLocationHash(): void {
  if (typeof window === 'undefined' || !window.location.hash) {
    return
  }
  const url = new URL(window.location.href)
  url.hash = ''
  window.history.replaceState(null, '', url)
}

function VocabExample({ example }: { example: string }) {
  return (
    <p className="mt-3 rounded-lg bg-stone-50 p-2.5 text-xs leading-relaxed text-stone-700 dark:bg-stone-950/70 dark:text-stone-300">
      <InlineText text={example} />
    </p>
  )
}

function DictionaryBadges({ item }: { item: DictionaryEntry }) {
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <span className="inline-block rounded-full bg-stone-100 px-2 py-0.5 text-[11px] font-medium text-stone-600 dark:bg-stone-800 dark:text-stone-300">
        {item.level}
      </span>
      {item.kind === 'grammar' && (
        <span className="inline-block rounded-full bg-violet-100 px-2 py-0.5 text-[11px] font-medium text-violet-800 dark:bg-violet-950/70 dark:text-violet-300">
          文法
        </span>
      )}
      {item.pos && (
        <span className="inline-block rounded-full bg-stone-100/80 px-2 py-0.5 text-[11px] text-stone-500 dark:bg-stone-800/80 dark:text-stone-400">
          {item.pos}
        </span>
      )}
    </div>
  )
}

function DictionaryPopoverCard({
  item,
  fallbackId,
  onClose,
}: {
  item: DictionaryEntry | undefined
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
            aria-label="辞書ポップアップを閉じる"
            className="flex h-8 w-8 items-center justify-center rounded-md text-xs text-stone-500 hover:bg-stone-100 dark:text-stone-400 dark:hover:bg-stone-800"
          >
            ✕
          </button>
        </div>
        <p className="text-xs text-stone-500 dark:text-stone-400">
          文脈に応じた文法・表現の注釈です。
        </p>
      </div>
    )
  }

  return (
    <div>
      <div className="flex items-start justify-between gap-2">
        <div>
          <DictionaryBadges item={item} />
          <h3 className="mt-1.5 text-lg font-bold text-stone-950 dark:text-stone-50">
            <InlineText text={item.kanji} />
          </h3>
          {shouldShowSeparateKana(item) && (
            <p className="text-xs text-stone-500 dark:text-stone-400">{item.kana}</p>
          )}
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="辞書ポップアップを閉じる"
          className="flex h-8 w-8 items-center justify-center rounded-md text-xs text-stone-500 hover:bg-stone-100 dark:text-stone-400 dark:hover:bg-stone-800"
        >
          ✕
        </button>
      </div>
      <p className="mt-2.5 text-sm text-stone-800 dark:text-stone-200">
        <RecallText>
          <InlineText text={item.meaning} />
        </RecallText>
      </p>
      {item.note && (
        <p className="mt-2 text-xs leading-relaxed text-stone-600 dark:text-stone-400">
          <InlineText text={item.note} />
        </p>
      )}
      {item.example && <VocabExample example={item.example} />}
    </div>
  )
}

export interface ChapterWorkViewProps extends WorkViewProps {
  readonly work: LoadedChapterWork
}

export function ChapterWorkView({
  work,
  onRecallAvailabilityChange,
}: ChapterWorkViewProps) {
  const { manifest, chaptersByFile, dictionary } = work
  const {
    preferences: { fontSize },
  } = useReader()
  const [mode, setMode] = React.useState<ChapterWorkMode>('chapters')
  const [chapterId, setChapterId] = React.useState<string>(() =>
    readInitialChapterId(manifest.chapters),
  )
  const [query, setQuery] = React.useState('')
  const [levelFilter, setLevelFilter] = React.useState<string>(ALL_LEVEL_KEY)

  const vocabItems = React.useMemo(() => Object.values(dictionary), [dictionary])
  const hasDictionary = vocabItems.length > 0

  const chapters = manifest.chapters
  const activeIndex = Math.max(
    0,
    chapters.findIndex((c) => c.id === chapterId),
  )
  const activeChapter = chapters[activeIndex] ?? chapters[0]
  const activeMarkdown = activeChapter ? (chaptersByFile[activeChapter.file] ?? '') : ''

  const parsedChapter = React.useMemo(
    () => parseMarkdownDocument(activeMarkdown),
    [activeMarkdown],
  )

  const hasInlineTokens = React.useMemo(
    () => blocksContainToken(parsedChapter.blocks),
    [parsedChapter.blocks],
  )

  React.useEffect(() => {
    onRecallAvailabilityChange(hasDictionary && (mode === 'vocab' || hasInlineTokens))
  }, [hasDictionary, hasInlineTokens, mode, onRecallAvailabilityChange])

  const chapterSubheadings = React.useMemo(
    () => parsedChapter.toc.filter((entry) => entry.level >= 2 && entry.level <= 3),
    [parsedChapter.toc],
  )

  const levels = React.useMemo(
    () => [ALL_LEVEL_KEY, ...Array.from(new Set(vocabItems.map((item) => item.level)))],
    [vocabItems],
  )

  const searchableVocab = React.useMemo(
    () =>
      vocabItems.map((item) => ({
        item,
        searchText: [
          item.kanji,
          stripAnnotations(item.kanji),
          item.kana,
          item.level,
          item.pos ?? '',
          item.meaning,
          stripAnnotations(item.meaning),
          item.note ?? '',
          stripAnnotations(item.note ?? ''),
          item.example ?? '',
          stripAnnotations(item.example ?? ''),
        ]
          .join('\n')
          .toLowerCase(),
      })),
    [vocabItems],
  )

  const filteredVocab = React.useMemo(() => {
    const trimmed = query.trim().toLowerCase()
    return searchableVocab
      .filter(({ item, searchText }) => {
        if (levelFilter !== ALL_LEVEL_KEY && item.level !== levelFilter) {
          return false
        }
        if (!trimmed) {
          return true
        }
        return searchText.includes(trimmed)
      })
      .map(({ item }) => item)
  }, [searchableVocab, levelFilter, query])

  const resolveTokenDisplay = React.useCallback(
    (node: TokenNode): readonly InlineNode[] | undefined => {
      if (node.hasExplicitDisplay) {
        return undefined
      }
      const entry = dictionary[node.id]
      if (!entry) {
        return undefined
      }
      const kanji = entry.kanji.replace(/^〜/, '')
      const kana = entry.kana.replace(/^〜/, '')
      if (kanji.includes('《')) {
        return parseInline(kanji)
      }
      if (kanji !== kana && kana) {
        return [{ type: 'ruby', base: kanji, reading: kana }]
      }
      return [{ type: 'text', content: kanji }]
    },
    [dictionary],
  )

  const resolveTokenKind = React.useCallback(
    (node: TokenNode): TokenKind | undefined => dictionary[node.id]?.kind,
    [dictionary],
  )

  const renderTokenPopover = React.useCallback(
    (node: TokenNode, close: () => void) => (
      <DictionaryPopoverCard
        item={dictionary[node.id]}
        fallbackId={node.id}
        onClose={close}
      />
    ),
    [dictionary],
  )

  const selectChapter = React.useCallback((nextId: string) => {
    setChapterId(nextId)
    syncChapterParam(nextId)
    window.scrollTo({ top: 0 })
  }, [])

  const selectMode = React.useCallback((nextMode: ChapterWorkMode) => {
    setMode(nextMode)
    clearLocationHash()
    window.scrollTo({ top: 0 })
  }, [])

  const modeOptions = React.useMemo<readonly SegmentedOption<ChapterWorkMode>[]>(
    () => [
      { value: 'chapters', label: `本文 (${chapters.length}章)` },
      { value: 'vocab', label: `語彙 (${vocabItems.length})` },
    ],
    [chapters.length, vocabItems.length],
  )

  const prevChapter = activeIndex > 0 ? chapters[activeIndex - 1] : undefined
  const nextChapter = activeIndex < chapters.length - 1 ? chapters[activeIndex + 1] : undefined
  const badgeLabel = manifest.badge ?? WORK_CATEGORY_LABELS[manifest.category]

  const sidebarHeader = (
    <div className="space-y-3">
      <div className="rounded-xl border border-stone-200 bg-white p-3.5 shadow-xs dark:border-stone-800 dark:bg-stone-900">
        <div className="flex items-center justify-between gap-2">
          <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-900 dark:bg-amber-950 dark:text-amber-300">
            {badgeLabel}
          </span>
          {hasDictionary && (
            <span className="text-[11px] text-stone-500 dark:text-stone-400">
              語彙 {vocabItems.length} 語
            </span>
          )}
        </div>
        <p className="mt-2 text-xs text-stone-500 dark:text-stone-400">
          {hasDictionary && hasInlineTokens
            ? '下線付きの語をタップすると辞書が表示されます。'
            : manifest.subtitle}
        </p>
        {hasDictionary && (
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

      {mode === 'vocab' && hasDictionary && (
        <SearchInput
          value={query}
          onChange={setQuery}
          placeholder="語彙・読み・意味・例文を検索 (/)"
          ariaLabel="語彙を検索"
        />
      )}
    </div>
  )

  const sidebarNav =
    mode === 'chapters' || !hasDictionary ? (
      <nav
        aria-label="章一覧"
        className="space-y-1 border-l border-stone-200 pl-3 text-sm dark:border-stone-800"
      >
        {chapters.map((chapter) => {
          const isActive = chapter.id === activeChapter?.id
          return (
            <div key={chapter.id}>
              <button
                type="button"
                onClick={() => selectChapter(chapter.id)}
                aria-current={isActive ? 'page' : undefined}
                className={`block w-full truncate rounded-md px-2 py-1 text-left transition-colors ${
                  isActive
                    ? 'bg-amber-50 font-semibold text-amber-950 dark:bg-amber-950/50 dark:text-amber-200'
                    : 'text-stone-600 hover:bg-stone-100 dark:text-stone-400 dark:hover:bg-stone-900'
                }`}
              >
                {chapter.title}
              </button>
              {isActive && chapterSubheadings.length > 0 && (
                <div className="mt-1 mb-1.5 space-y-0.5 pl-3">
                  {chapterSubheadings.map((heading) => (
                    <a
                      key={heading.id}
                      href={`#${heading.id}`}
                      className={`block truncate rounded px-2 py-0.5 text-xs text-stone-500 transition-colors hover:bg-stone-100 hover:text-stone-900 dark:text-stone-400 dark:hover:bg-stone-900 dark:hover:text-stone-100 ${
                        heading.level >= 3 ? 'pl-3' : ''
                      }`}
                    >
                      {heading.title}
                    </a>
                  ))}
                </div>
              )}
            </div>
          )
        })}
      </nav>
    ) : (
      <div className="space-y-1.5">
        <span className="block text-[11px] font-semibold tracking-wider text-stone-500 dark:text-stone-400">
          レベル別
        </span>
        {levels.map((level) => {
          const isActive = levelFilter === level
          return (
            <button
              key={level}
              type="button"
              onClick={() => setLevelFilter(level)}
              aria-current={isActive ? 'page' : undefined}
              className={`block w-full truncate rounded-md px-2.5 py-1.5 text-left text-xs font-medium transition-colors ${
                isActive
                  ? 'bg-amber-50 font-semibold text-amber-950 dark:bg-amber-950/50 dark:text-amber-200'
                  : 'text-stone-600 hover:bg-stone-100 dark:text-stone-400 dark:hover:bg-stone-900'
              }`}
            >
              {formatLevelLabel(level)}
            </button>
          )
        })}
      </div>
    )

  return (
    <SidebarLayout
      sidebarHeader={sidebarHeader}
      sidebarNav={sidebarNav}
      mobileNavLabel={mode === 'chapters' || !hasDictionary ? '章を選ぶ' : 'レベルで絞り込む'}
    >
      {mode === 'chapters' || !hasDictionary ? (
        <main className={`min-w-0 max-w-3xl space-y-6 ${READER_FONT_SIZE_CLASSES[fontSize]}`}>
          {activeChapter ? (
            <>
              <header className="border-b border-stone-200 pb-4 dark:border-stone-800">
                <h1 className="text-2xl font-bold text-stone-950 dark:text-stone-50">
                  {activeChapter.title}
                </h1>
                {activeChapter.subtitle && (
                  <p className="mt-1 text-sm font-medium text-stone-500 dark:text-stone-400">
                    {activeChapter.subtitle}
                  </p>
                )}
                {activeChapter.summary && (
                  <p className="mt-3 rounded-r-lg border-l-3 border-amber-500/70 bg-amber-50/50 py-2 pr-3 pl-3.5 text-sm leading-relaxed text-stone-700 dark:border-amber-400/60 dark:bg-amber-950/20 dark:text-stone-300">
                    {activeChapter.summary}
                  </p>
                )}
              </header>

              <DocumentRenderer
                blocks={parsedChapter.blocks}
                {...(hasDictionary
                  ? { resolveTokenDisplay, resolveTokenKind, renderTokenPopover }
                  : {})}
              />

              <PrevNextNav
                {...(prevChapter
                  ? { prev: { label: prevChapter.title, onClick: () => selectChapter(prevChapter.id) } }
                  : {})}
                {...(nextChapter
                  ? { next: { label: nextChapter.title, onClick: () => selectChapter(nextChapter.id) } }
                  : {})}
              />
            </>
          ) : (
            <div className="rounded-xl border border-dashed border-stone-300 p-8 text-center text-sm text-stone-500 dark:border-stone-700 dark:text-stone-400">
              この作品にはまだ章が登録されていません。
            </div>
          )}
        </main>
      ) : (
        <main className="space-y-5">
          <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-stone-200 pb-4 dark:border-stone-800">
            <div>
              <h1 className="text-xl font-bold text-stone-950 dark:text-stone-50">
                収録語彙・用語一覧
              </h1>
              <p className="mt-1 text-xs text-stone-500 dark:text-stone-400">
                上部の「意味：隠す」を使うと意味を伏せて確認できます。
              </p>
            </div>
            <span className="text-xs font-medium text-stone-500 dark:text-stone-400">
              {filteredVocab.length} / {vocabItems.length} 語
            </span>
          </div>

          {filteredVocab.length === 0 ? (
            <div className="rounded-xl border border-dashed border-stone-300 p-8 text-center text-sm text-stone-500 dark:border-stone-700 dark:text-stone-400">
              検索条件に一致する語彙がありません。
            </div>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2">
              {filteredVocab.map((item) => (
                <article
                  key={item.id}
                  className="flex flex-col justify-between rounded-xl border border-stone-200/90 bg-white p-4 shadow-xs dark:border-stone-800 dark:bg-stone-900/90"
                >
                  <div>
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <h2 className="text-base font-bold text-stone-950 dark:text-stone-50">
                          <InlineText text={item.kanji} />
                        </h2>
                        {shouldShowSeparateKana(item) && (
                          <p className="text-xs text-stone-500 dark:text-stone-400">{item.kana}</p>
                        )}
                      </div>
                      <DictionaryBadges item={item} />
                    </div>
                    <p className="mt-2.5 text-sm leading-relaxed text-stone-800 dark:text-stone-200">
                      <RecallText>
                        <InlineText text={item.meaning} />
                      </RecallText>
                    </p>
                    {item.note && (
                      <p className="mt-2 text-xs leading-relaxed text-stone-600 dark:text-stone-400">
                        <InlineText text={item.note} />
                      </p>
                    )}
                  </div>
                  {item.example && <VocabExample example={item.example} />}
                </article>
              ))}
            </div>
          )}
        </main>
      )}
    </SidebarLayout>
  )
}
