import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { parseMarkdownDocument } from './parser'
import { DocumentRenderer } from './renderer'
import { ReaderProvider, useReader } from './state'

function FuriganaToggleProbe() {
  const { preferences, toggleFurigana } = useReader()
  return (
    <button type="button" onClick={toggleFurigana}>
      {preferences.showFurigana ? 'Hide Furigana' : 'Show Furigana'}
    </button>
  )
}

describe('DocumentRenderer & ReaderProvider', () => {
  it('renders ruby annotations and hides readings when furigana is toggled off', () => {
    const doc = parseMarkdownDocument('# 郵便口【ゆうびんぐち】\n\n奇蹟【きせき】が起きた。')

    render(
      <ReaderProvider initialPreferences={{ showFurigana: true }}>
        <FuriganaToggleProbe />
        <DocumentRenderer blocks={doc.blocks} />
      </ReaderProvider>,
    )

    expect(screen.getByText('ゆうびんぐち')).toBeInTheDocument()
    expect(screen.getByText('きせき')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Hide Furigana' }))

    expect(screen.queryByText('ゆうびんぐち')).not.toBeInTheDocument()
    expect(screen.queryByText('きせき')).not.toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('郵便口')
  })

  it('renders tokens as buttons only when onTokenSelect is provided', () => {
    const doc = parseMarkdownDocument('これは[[g:te_shimau|てしまう]]の例です。')
    const handleSelect = vi.fn()

    const { rerender } = render(
      <ReaderProvider>
        <DocumentRenderer blocks={doc.blocks} />
      </ReaderProvider>,
    )
    expect(screen.queryByRole('button', { name: 'てしまう' })).not.toBeInTheDocument()

    rerender(
      <ReaderProvider>
        <DocumentRenderer blocks={doc.blocks} onTokenSelect={handleSelect} />
      </ReaderProvider>,
    )

    fireEvent.click(screen.getByRole('button', { name: 'てしまう' }))
    expect(handleSelect).toHaveBeenCalledWith({
      type: 'token',
      id: 'te_shimau',
      kind: 'grammar',
      children: [{ type: 'text', content: 'てしまう' }],
    })
  })
})
