import { ReaderProvider } from '@jp/reader'
import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { App } from './App'
import { ChapterWorkView } from './ChapterWorkView'
import type { LoadedChapterWork } from './ChapterWorkView'

describe('Portal App', () => {
  it('renders the Library shelf on / without reader controls and opens works cleanly', async () => {
    render(<App />)

    expect(screen.getByRole('heading', { level: 1, name: '書棚' })).toBeInTheDocument()
    expect(screen.queryByRole('group', { name: 'ルビ表示' })).not.toBeInTheDocument()
    expect(screen.queryByRole('group', { name: '意味の表示' })).not.toBeInTheDocument()

    // Open Namiya guide from shelf
    fireEvent.click(screen.getByRole('link', { name: /ナミヤ雑貨店の奇蹟/ }))

    expect(await screen.findByRole('heading', { level: 1 })).toHaveTextContent('ナミヤ雑貨店の奇蹟')
    expect(screen.getByText('ざっかてん')).toBeInTheDocument()
    expect(screen.getByRole('navigation', { name: '目次' })).toBeInTheDocument()
    expect(screen.getByRole('group', { name: 'ルビ表示' })).toBeInTheDocument()
    // 意味 recall control is hidden in 本文ガイド (no recallable glosses)
    expect(screen.queryByRole('group', { name: '意味の表示' })).not.toBeInTheDocument()

    // Toggle furigana off
    fireEvent.click(screen.getByRole('button', { name: 'ルビ非表示' }))
    expect(screen.queryByText('ざっかてん')).not.toBeInTheDocument()

    // Return to Library shelf via header back link
    fireEvent.click(screen.getByRole('link', { name: /書棚/ }))
    expect(screen.getByRole('heading', { level: 1, name: '書棚' })).toBeInTheDocument()
  })

  it('shows contextual 意味 recall blur in N2 vocab cards and supports filtering', async () => {
    window.history.replaceState(null, '', '/?work=namiya-n2')
    render(<App />)

    expect(await screen.findByRole('heading', { level: 1 })).toHaveTextContent('ナミヤ雑貨店の奇蹟')
    expect(screen.queryByRole('group', { name: '意味の表示' })).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /語彙 \(/ }))
    expect(screen.getByRole('heading', { level: 1, name: 'JLPT N2 重要語彙・慣用句カード' })).toBeInTheDocument()
    expect(screen.getByRole('group', { name: '意味の表示' })).toBeInTheDocument()

    // Filter vocab cards by search
    const searchInput = screen.getByRole('searchbox', { name: '読書ガイド内を検索' })
    fireEvent.change(searchInput, { target: { value: 'バブル' } })
    expect(screen.queryByText('ためら')).not.toBeInTheDocument()
    expect(screen.getByText('ばぶるけいき')).toBeInTheDocument()

    // Enable Recall Blur and reveal a blurred meaning on click
    fireEvent.click(screen.getByRole('button', { name: '隠す' }))
    const blurredMeanings = screen.getAllByTitle('クリックまたはホバーで表示')
    expect(blurredMeanings.length).toBeGreaterThan(0)
    const firstMeaning = blurredMeanings[0]!
    expect(firstMeaning).toHaveAttribute('aria-pressed', 'false')
    expect(firstMeaning.className).toContain('blur-[5px]')

    fireEvent.click(firstMeaning)
    expect(firstMeaning).toHaveAttribute('aria-pressed', 'true')
    expect(firstMeaning.className).toContain('blur-0')
  })

  it('integrates MH2ndG chapters, dictionary popovers, and Japanese vocab deck', async () => {
    window.history.replaceState(null, '', '/?view=mh2ndg')
    render(<App />)

    expect(
      await screen.findByRole('heading', { level: 1, name: '第一章：システムとポッケ村の施設' }),
    ).toBeInTheDocument()
    expect(screen.getByText('え')).toBeInTheDocument()
    expect(screen.getByRole('group', { name: '意味の表示' })).toBeInTheDocument()

    // Clicking a vocab token opens its dictionary popover and closes cleanly
    fireEvent.click(screen.getByRole('button', { name: /預かり所/ }))
    expect(screen.getByRole('heading', { level: 3, name: '預かり所' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '辞書ポップアップを閉じる' }))
    expect(screen.queryByRole('heading', { level: 3, name: '預かり所' })).not.toBeInTheDocument()

    // Switch to MH2ndG vocab deck and test empty state
    fireEvent.click(screen.getByRole('button', { name: /語彙 \(/ }))
    const vocabSearch = screen.getByRole('searchbox', { name: '語彙を検索' })
    fireEvent.change(vocabSearch, { target: { value: '存在しない語彙テスト' } })
    expect(screen.getByText('検索条件に一致する語彙がありません。')).toBeInTheDocument()
  })

  it('integrates N3 curriculum, quizzes, matrices, and preserved /renshuu-n3/ fallback link', async () => {
    window.history.replaceState(null, '', '/?work=n3-grammar')
    render(<App />)

    expect(await screen.findByRole('heading', { level: 1, name: 'Using 初めて' })).toBeInTheDocument()
    expect(screen.getByText('確認クイズ')).toBeInTheDocument()
    expect(screen.getByRole('group', { name: '意味の表示' })).toBeInTheDocument()

    const fallbackLink = screen.getByRole('link', { name: /旧Renshuu N3版を開く/ })
    expect(fallbackLink).toHaveAttribute('href', './renshuu-n3/')

    // Global furigana toggle applies to N3 curriculum
    expect(screen.getByText('ひとりぐ')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'ルビ非表示' }))
    expect(screen.queryByText('ひとりぐ')).not.toBeInTheDocument()

    // Switch to Synonym Matrices -> hides 意味 recall control
    fireEvent.click(screen.getByRole('button', { name: /類義表現/ }))
    expect(screen.getByText('最小対テスト')).toBeInTheDocument()
    expect(screen.queryByRole('group', { name: '意味の表示' })).not.toBeInTheDocument()
  })

  it('restores chapter and lesson position from URL query params across reloads', async () => {
    window.history.replaceState(null, '', '/?work=mh2ndg&chapter=c02')
    const { unmount } = render(<App />)

    expect(await screen.findByRole('heading', { level: 1, name: /第二章/ })).toBeInTheDocument()
    unmount()

    window.history.replaceState(null, '', '/?work=n3-grammar&lesson=L06')
    render(<App />)

    expect(await screen.findByText(/第6課・L06/)).toBeInTheDocument()
  })

  it('matches plain Japanese queries against inline-ruby dictionary entries in ChapterWorkView', () => {
    const sampleWork: LoadedChapterWork = {
      manifest: {
        id: 'sample-book',
        category: 'book',
        title: 'テスト書籍',
        subtitle: '検索テスト',
        level: 'N2',
        chapters: [{ id: 'c01', title: '第一章', file: 'chapters/01.md' }],
      },
      chaptersByFile: { 'chapters/01.md': '本文テスト。' },
      dictionary: {
        '〜ざるを得ない': {
          id: '〜ざるを得ない',
          kind: 'grammar',
          kanji: '〜ざるを得《え》ない',
          kana: '〜ざるをえない',
          meaning: 'Cannot help but.',
          level: 'N2',
          example: '過酷《かこく》な狩猟《しゅりょう》を生き抜かざるを得《え》ない。',
        },
      },
    }

    render(
      <ReaderProvider>
        <ChapterWorkView work={sampleWork} onRecallAvailabilityChange={() => {}} />
      </ReaderProvider>,
    )

    fireEvent.click(screen.getByRole('button', { name: /語彙 \(/ }))
    const searchInput = screen.getByRole('searchbox', { name: '語彙を検索' })

    fireEvent.change(searchInput, { target: { value: 'ざるを得ない' } })
    expect(screen.getByText('Cannot help but.')).toBeInTheDocument()

    fireEvent.change(searchInput, { target: { value: '過酷な狩猟' } })
    expect(screen.getByText('Cannot help but.')).toBeInTheDocument()
  })
})
