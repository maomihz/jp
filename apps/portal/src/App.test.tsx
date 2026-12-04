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

  it('switches between reader and catalog views', () => {
    render(<App />)

    fireEvent.click(screen.getByRole('button', { name: 'カタログ' }))
    expect(screen.getByText('プラットフォーム・カタログ')).toBeInTheDocument()
    expect(screen.getByText('Renshuu N3 Grammar Companion')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'リーダーで開く' }))
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('ナミヤ雑貨店の奇蹟')
  })
})
