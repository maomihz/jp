import { describe, expect, it } from 'vitest'
import { extractPlainText, parseInline, parseMarkdownDocument, stripAnnotations } from './parser'

describe('parseInline', () => {
  it('attaches Aozora and legacy curriculum {base|reading} furigana cleanly', () => {
    const nodes = parseInline('ナミヤ雑貨店《ざっかてん》の奇蹟《きせき》と{一人暮|ひとりぐ}らしを得《え》る')
    expect(nodes).toEqual([
      { type: 'text', content: 'ナミヤ' },
      { type: 'ruby', base: '雑貨店', reading: 'ざっかてん' },
      { type: 'text', content: 'の' },
      { type: 'ruby', base: '奇蹟', reading: 'きせき' },
      { type: 'text', content: 'と' },
      { type: 'ruby', base: '一人暮', reading: 'ひとりぐ' },
      { type: 'text', content: 'らしを' },
      { type: 'ruby', base: '得', reading: 'え' },
      { type: 'text', content: 'る' },
    ])
    expect(extractPlainText(nodes)).toBe('ナミヤ雑貨店の奇蹟と一人暮らしを得る')
  })

  it('supports explicit pipe ruby delimiters, line breaks, nested emphasis, and tokens with ruby', () => {
    const nodes = parseInline('**｜丸光園《まるこうえん》 *注記***<br/>`code`[[〜てしまう|仕舞《しま》う]]')
    expect(nodes).toEqual([
      {
        type: 'emphasis',
        style: 'strong',
        children: [
          { type: 'ruby', base: '丸光園', reading: 'まるこうえん' },
          { type: 'text', content: ' ' },
          { type: 'emphasis', style: 'em', children: [{ type: 'text', content: '注記' }] },
        ],
      },
      { type: 'break' },
      {
        type: 'emphasis',
        style: 'code',
        children: [{ type: 'text', content: 'code' }],
      },
      {
        type: 'token',
        id: '〜てしまう',
        hasExplicitDisplay: true,
        children: [
          { type: 'ruby', base: '仕舞', reading: 'しま' },
          { type: 'text', content: 'う' },
        ],
      },
    ])
  })

  it('preserves Japanese lenticular brackets 【…】, kanji before {base|reading}, and rejects broken token+ruby nesting', () => {
    const nodes = parseInline('重要【注記】と私{一人暮|ひとりぐ}らしと漢字《かんじ}と｜[[語]]《よみ》')
    expect(nodes).toEqual([
      { type: 'text', content: '重要【注記】と私' },
      { type: 'ruby', base: '一人暮', reading: 'ひとりぐ' },
      { type: 'text', content: 'らしと漢字《かんじ}と｜' },
      {
        type: 'token',
        id: '語',
        hasExplicitDisplay: false,
        children: [{ type: 'text', content: '語' }],
      },
      { type: 'text', content: '《よみ》' },
    ])
  })
})

describe('parseMarkdownDocument', () => {
  it('parses headings up to h6, nested lists, aligned tables, and fenced code blocks', () => {
    const md = [
      '##### 小見出し：郵便口《ゆうびんぐち》',
      '',
      '1. 親項目',
      '   - 子項目A',
      '   - 子項目B',
      '2. 次の親項目',
      '',
      '| 語彙 | 読み |',
      '| :--- | ---: |',
      '| 奇蹟《きせき》 | きせき |',
      '',
      '````md',
      '```nested```',
      '````',
    ].join('\n')

    const doc = parseMarkdownDocument(md)
    expect(doc.toc).toEqual([
      { id: 'section-1', level: 5, title: '小見出し：郵便口' },
    ])
    expect(doc.blocks.map((block) => block.type)).toEqual([
      'heading',
      'list',
      'table',
      'code',
    ])
    const listBlock = doc.blocks[1]
    expect(listBlock?.type).toBe('list')
    if (listBlock?.type === 'list') {
      expect(listBlock.items).toHaveLength(2)
      expect(listBlock.items[0]?.children?.items).toHaveLength(2)
    }
    const tableBlock = doc.blocks[2]
    expect(tableBlock?.type).toBe('table')
    if (tableBlock?.type === 'table') {
      expect(tableBlock.alignments).toEqual(['left', 'right'])
    }
  })

  it('preserves pipe delimiters inside tokens, brace ruby, and inline code within tables', () => {
    const md = [
      '| 表現 | 例 |',
      '| --- | --- |',
      '| [[得る|得《え》る]] | {一人暮|ひとりぐ}らし `a | b` |',
    ].join('\n')
    const doc = parseMarkdownDocument(md)
    const tableBlock = doc.blocks[0]
    expect(tableBlock?.type).toBe('table')
    if (tableBlock?.type === 'table') {
      expect(tableBlock.rows).toHaveLength(1)
      const [firstRow] = tableBlock.rows
      expect(firstRow).toHaveLength(2)
      expect(extractPlainText(firstRow?.[0] ?? [])).toBe('得る')
      expect(extractPlainText(firstRow?.[1] ?? [])).toBe('一人暮らし a | b')
    }
  })

  it('handles whitespace-only list markers without hanging', () => {
    const doc = parseMarkdownDocument('- \n1. \n本文')
    expect(doc.blocks.map((block) => block.type)).toEqual(['list', 'list', 'paragraph'])
  })
})

describe('stripAnnotations', () => {
  it('strips ruby and token annotations while preserving raw Markdown, 【…】 brackets, code, and CRLF', () => {
    const annotated = [
      '# **ナミヤ雑貨店《ざっかてん》**の奇蹟《きせき》【重要】',
      '',
      '> [[預かり所]]から[[〜ざるを得ない|ざるを得《え》ません]]。{一人暮|ひとりぐ}らしと｜丸光園《まるこうえん》。',
      '',
      'インライン`漢字《かんじ》[[raw]]`はそのまま。',
      '',
      '```txt',
      'コード内の奇蹟《きせき》と[[語]]は維持',
      '```',
    ].join('\r\n')

    const expected = [
      '# **ナミヤ雑貨店**の奇蹟【重要】',
      '',
      '> 預かり所からざるを得ません。一人暮らしと丸光園。',
      '',
      'インライン`漢字《かんじ》[[raw]]`はそのまま。',
      '',
      '```txt',
      'コード内の奇蹟《きせき》と[[語]]は維持',
      '```',
    ].join('\r\n')

    expect(
      stripAnnotations(annotated, {
        resolveTokenSurface: (id) => (id === '預かり所' ? '預かり所' : undefined),
      }),
    ).toBe(expected)

    expect(stripAnnotations('私{一人暮|ひとりぐ}らし')).toBe('私一人暮らし')
    expect(stripAnnotations('[[漢字|漢字]]《かんじ》')).toBe('漢字《かんじ》')
    expect(stripAnnotations('漢字《かんじ}')).toBe('漢字《かんじ}')
  })
})
