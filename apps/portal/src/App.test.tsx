import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { App } from './App'

describe('Portal App', () => {
  it('renders the Namiya reading guide with toggleable furigana and TOC', () => {
    render(<App />)

    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('ナミヤ雑貨店の奇蹟')
    expect(screen.getByText('ざっかてん')).toBeInTheDocument()
    expect(screen.getByRole('navigation', { name: 'Table of contents' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'N3文法' })).toHaveAttribute('href', './renshuu-n3/')

    fireEvent.click(screen.getByRole('button', { name: /ふりがな/ }))
    expect(screen.queryByText('ざっかてん')).not.toBeInTheDocument()
  })

  it('switches between reader and catalog views and opens integrated docs', () => {
    render(<App />)

    fireEvent.click(screen.getByRole('button', { name: 'カタログ' }))
    expect(screen.getByText('プラットフォーム・カタログ')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'アプリを開く' })).toHaveAttribute('href', './renshuu-n3/')

    const openButtons = screen.getAllByRole('button', { name: 'リーダーで開く' })
    expect(openButtons).toHaveLength(2)
    fireEvent.click(openButtons[0]!)
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('ナミヤ雑貨店の奇蹟')
  })
})
