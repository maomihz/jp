import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { App } from './App'

describe('Portal App', () => {
  it('renders the Namiya reading guide with toggleable furigana and TOC', () => {
    render(<App />)

    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('ナミヤ雑貨店の奇蹟')
    expect(screen.getByText('ざっかてん')).toBeInTheDocument()
    expect(screen.getByRole('navigation', { name: 'Table of contents' })).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /ふりがな/ }))
    expect(screen.queryByText('ざっかてん')).not.toBeInTheDocument()
  })

  it('integrates N3 grammar curriculum, quizzes, and synonym matrices inside the same shell', () => {
    render(<App />)

    fireEvent.click(screen.getByRole('button', { name: 'N3 文法' }))
    expect(screen.getByRole('heading', { level: 2, name: 'Using 初めて' })).toBeInTheDocument()
    expect(screen.getByText('確認クイズ')).toBeInTheDocument()

    // Global furigana toggle applies to N3 curriculum too
    expect(screen.getByText('ひとりぐ')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /ふりがな/ }))
    expect(screen.queryByText('ひとりぐ')).not.toBeInTheDocument()

    // Switch to next lesson
    fireEvent.click(screen.getByRole('button', { name: /次のレッスン/ }))
    expect(screen.getByRole('heading', { level: 2 })).not.toHaveTextContent('Using 初めて')

    // Switch to Synonym Matrices
    fireEvent.click(screen.getByRole('button', { name: /類義表現/ }))
    expect(screen.getByText('最小対テスト')).toBeInTheDocument()
  })

  it('links to the preserved full Renshuu N3 subpage and supports N2 vocab cards with recall blur', () => {
    render(<App />)

    const subpageLink = screen.getByRole('link', { name: /Renshuu N3/ })
    expect(subpageLink).toHaveAttribute('href', './renshuu-n3/')

    fireEvent.click(screen.getByRole('button', { name: /N2 語彙/ }))
    expect(screen.getByRole('heading', { level: 2, name: 'N2 重要語彙・慣用句カード' })).toBeInTheDocument()
    expect(screen.getAllByText('ためら').length).toBeGreaterThan(0)

    // Filter vocab cards by search
    const searchInput = screen.getByRole('searchbox', { name: 'Search reading guide' })
    fireEvent.change(searchInput, { target: { value: 'バブル' } })
    expect(screen.queryByText('ためら')).not.toBeInTheDocument()
    expect(screen.getByText('ばぶるけいき')).toBeInTheDocument()

    // Enable Recall Blur and reveal a blurred meaning on click
    fireEvent.click(screen.getByRole('button', { name: 'Blur' }))
    const blurredMeanings = screen.getAllByTitle('Click or hover to reveal')
    expect(blurredMeanings.length).toBeGreaterThan(0)
    const firstMeaning = blurredMeanings[0]!
    expect(firstMeaning).toHaveAttribute('aria-pressed', 'false')
    expect(firstMeaning.className).toContain('blur-[5px]')

    fireEvent.click(firstMeaning)
    expect(firstMeaning).toHaveAttribute('aria-pressed', 'true')
    expect(firstMeaning.className).toContain('blur-0')
  })

  it('integrates MH2ndG chapters, interactive vocab tokens, and vocab deck inside the shell', () => {
    render(<App />)

    fireEvent.click(screen.getByRole('button', { name: 'MH2ndG' }))
    expect(
      screen.getByRole('heading', { level: 2, name: '第一章：システムとポッケ村の施設' }),
    ).toBeInTheDocument()
    // Double-angle furigana 《え》 inside [[...|...]] renders as <rt>
    expect(screen.getByText('え')).toBeInTheDocument()

    // Clicking a vocab token (rendered as kanji + furigana, not raw id) opens its dictionary popover
    fireEvent.click(screen.getByRole('button', { name: /預かり所/ }))
    expect(screen.getByRole('heading', { level: 3, name: '預かり所' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Close dictionary popover' }))
    expect(screen.queryByRole('heading', { level: 3, name: '預かり所' })).not.toBeInTheDocument()

    // Switch to MH2ndG vocab deck
    fireEvent.click(screen.getByRole('tab', { name: /語彙/ }))
    expect(screen.getByRole('searchbox', { name: 'Search MH2ndG vocabulary' })).toBeInTheDocument()
  })
})
