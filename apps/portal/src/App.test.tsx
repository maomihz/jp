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

    // Switch to Synonym Matrices
    fireEvent.click(screen.getByRole('button', { name: /類義表現/ }))
    expect(screen.getByText('最小対テスト')).toBeInTheDocument()
  })
})
