import type {
  BlockNode,
  DocumentTocEntry,
  HeadingLevel,
  InlineNode,
  ListItem,
  ListNode,
  ParsedDocument,
  TableAlignment,
  TokenKind,
} from './schema'

const PAIRED_READING_SOURCE = '(?:《([^《》\\n]+)》|【([^【】\\n]+)】|\\{([^|{}\\n]+)\\})'
const PIPE_RUBY_SOURCE = `｜([^｜\\n【】{}《》\\[\\]]+)${PAIRED_READING_SOURCE}`
const KANJI_RUBY_SOURCE = `([\\u4E00-\\u9FFF\\u3400-\\u4DBF々ヶヵ]+)${PAIRED_READING_SOURCE}`
const BRACE_PIPE_RUBY_SOURCE = '\\{([^|\\n{}]+)\\|([^}\\n]+)\\}'
const TOKEN_SOURCE = '\\[\\[(?:(v|g):)?([^\\]|]+)(?:\\|([^\\]]+))?\\]\\]'

const RUBY_PATTERN = new RegExp(
  `${PIPE_RUBY_SOURCE}|${KANJI_RUBY_SOURCE}|${BRACE_PIPE_RUBY_SOURCE}`,
  'g',
)
const RUBY_OR_TOKEN_PATTERN = new RegExp(
  `${PIPE_RUBY_SOURCE}|${KANJI_RUBY_SOURCE}|${BRACE_PIPE_RUBY_SOURCE}|${TOKEN_SOURCE}`,
  'g',
)

// Matches optional explicit Aozora delimiter ｜base《reading》 or a kanji run before paired 【reading】 / {reading} / 《reading》,
// curriculum {base|reading}, inline tokens [[id|display]], <br/> breaks, inline code, bold, and italic.
const INLINE_PATTERN = new RegExp(
  `${PIPE_RUBY_SOURCE}|${KANJI_RUBY_SOURCE}|${BRACE_PIPE_RUBY_SOURCE}|${TOKEN_SOURCE}|<br\\s*\\/?>|\`([^\`\\n]+)\`|\\*\\*(.+?)\\*\\*(?!\\*)|\\*([^*\\n]+)\\*`,
  'g',
)

function appendText(nodes: InlineNode[], content: string): void {
  if (!content) {
    return
  }
  const previous = nodes.at(-1)
  if (previous?.type === 'text') {
    previous.content += content
    return
  }
  nodes.push({ type: 'text', content })
}

export function parseInline(input: string): InlineNode[] {
  const nodes: InlineNode[] = []
  const pattern = new RegExp(INLINE_PATTERN.source, 'g')
  let lastIndex = 0
  let match = pattern.exec(input)

  while (match !== null) {
    if (match.index > lastIndex) {
      appendText(nodes, input.slice(lastIndex, match.index))
    }

    const [
      fullMatch,
      pipeBase,
      pipeReadingAozora,
      pipeReadingLenticular,
      pipeReadingBrace,
      kanjiBase,
      kanjiReadingAozora,
      kanjiReadingLenticular,
      kanjiReadingBrace,
      bracePipeBase,
      bracePipeReading,
      tokenPrefix,
      tokenId,
      tokenDisplay,
      codeText,
      boldText,
      italicText,
    ] = match

    const pipeReading = pipeReadingAozora ?? pipeReadingLenticular ?? pipeReadingBrace
    const kanjiReading = kanjiReadingAozora ?? kanjiReadingLenticular ?? kanjiReadingBrace

    if (pipeBase !== undefined && pipeReading !== undefined) {
      nodes.push({ type: 'ruby', base: pipeBase, reading: pipeReading })
    } else if (kanjiBase !== undefined && kanjiReading !== undefined) {
      nodes.push({ type: 'ruby', base: kanjiBase, reading: kanjiReading })
    } else if (bracePipeBase !== undefined && bracePipeReading !== undefined) {
      nodes.push({ type: 'ruby', base: bracePipeBase, reading: bracePipeReading })
    } else if (tokenId !== undefined) {
      const kind: TokenKind = tokenPrefix === 'g' ? 'grammar' : 'vocab'
      nodes.push({
        type: 'token',
        id: tokenId,
        kind,
        hasExplicitDisplay: tokenDisplay !== undefined,
        children: parseInline(tokenDisplay ?? tokenId),
      })
    } else if (fullMatch.startsWith('<br')) {
      nodes.push({ type: 'break' })
    } else if (codeText !== undefined) {
      nodes.push({
        type: 'emphasis',
        style: 'code',
        children: [{ type: 'text', content: codeText }],
      })
    } else if (boldText !== undefined) {
      nodes.push({
        type: 'emphasis',
        style: 'strong',
        children: parseInline(boldText),
      })
    } else if (italicText !== undefined) {
      nodes.push({
        type: 'emphasis',
        style: 'em',
        children: parseInline(italicText),
      })
    }

    lastIndex = pattern.lastIndex
    match = pattern.exec(input)
  }

  if (lastIndex < input.length) {
    appendText(nodes, input.slice(lastIndex))
  }

  return nodes
}

export interface StripAnnotationsOptions {
  readonly resolveTokenSurface?: (id: string) => string | undefined
}

function stripRubyOnly(text: string): string {
  return text.replace(
    RUBY_PATTERN,
    (
      _match,
      pipeBase: string | undefined,
      _p1: string | undefined,
      _p2: string | undefined,
      _p3: string | undefined,
      kanjiBase: string | undefined,
      _k1: string | undefined,
      _k2: string | undefined,
      _k3: string | undefined,
      braceBase: string | undefined,
    ) => pipeBase ?? kanjiBase ?? braceBase ?? '',
  )
}

function stripInlineAnnotations(line: string, options?: StripAnnotationsOptions): string {
  return line
    .split(/(`[^`\n]+`)/)
    .map((segment, index) => {
      if (index % 2 === 1) {
        return segment
      }
      return segment.replace(
        RUBY_OR_TOKEN_PATTERN,
        (
          _match,
          pipeBase: string | undefined,
          _p1: string | undefined,
          _p2: string | undefined,
          _p3: string | undefined,
          kanjiBase: string | undefined,
          _k1: string | undefined,
          _k2: string | undefined,
          _k3: string | undefined,
          braceBase: string | undefined,
          _braceReading: string | undefined,
          _tokenPrefix: string | undefined,
          tokenId: string | undefined,
          tokenSurface: string | undefined,
        ) => {
          if (tokenId !== undefined) {
            return stripRubyOnly(tokenSurface ?? options?.resolveTokenSurface?.(tokenId) ?? tokenId)
          }
          return pipeBase ?? kanjiBase ?? braceBase ?? ''
        },
      )
    })
    .join('')
}

export function stripAnnotations(markdown: string, options?: StripAnnotationsOptions): string {
  const parts = markdown.split(/(\r?\n)/)
  let fenceClosePattern: RegExp | null = null

  for (let index = 0; index < parts.length; index += 2) {
    const line = parts[index] ?? ''
    const trimmed = line.trim()

    if (fenceClosePattern) {
      if (fenceClosePattern.test(trimmed)) {
        fenceClosePattern = null
      }
      continue
    }

    const fenceMatch = /^(`{3,})/.exec(trimmed)
    if (fenceMatch) {
      fenceClosePattern = new RegExp(`^\`{${fenceMatch[1]!.length},}\\s*$`)
      continue
    }

    parts[index] = stripInlineAnnotations(line, options)
  }

  return parts.join('')
}

export function extractPlainText(nodes: readonly InlineNode[]): string {
  return nodes
    .map((node) => {
      switch (node.type) {
        case 'text':
          return node.content
        case 'break':
          return ' '
        case 'ruby':
          return node.base
        case 'token':
        case 'emphasis':
          return extractPlainText(node.children)
      }
    })
    .join('')
}

function splitTableRow(line: string): string[] {
  const trimmed = line.trim().replace(/^\|/, '').replace(/\|$/, '')
  const cells: string[] = []
  let current = ''
  let escaped = false
  let inToken = false
  let braceDepth = 0
  let inCode = false

  for (let index = 0; index < trimmed.length; index += 1) {
    const ch = trimmed[index]!
    if (escaped) {
      current += ch
      escaped = false
      continue
    }
    if (ch === '\\') {
      escaped = true
      continue
    }
    if (ch === '`') {
      inCode = !inCode
      current += ch
      continue
    }
    if (!inCode) {
      if (!inToken && ch === '[' && trimmed[index + 1] === '[') {
        inToken = true
        current += '[['
        index += 1
        continue
      }
      if (inToken && ch === ']' && trimmed[index + 1] === ']') {
        inToken = false
        current += ']]'
        index += 1
        continue
      }
      if (ch === '{') {
        braceDepth += 1
      } else if (ch === '}' && braceDepth > 0) {
        braceDepth -= 1
      }
      if (ch === '|' && !inToken && braceDepth === 0) {
        cells.push(current.trim())
        current = ''
        continue
      }
    }
    current += ch
  }
  cells.push(current.trim())
  return cells
}

function parseTableAlignments(line: string): TableAlignment[] | null {
  const trimmed = line.trim()
  if (!trimmed.includes('|')) {
    return null
  }
  const cells = splitTableRow(trimmed)
  if (cells.length === 0 || !cells.every((cell) => /^:?-{2,}:?$/.test(cell))) {
    return null
  }
  return cells.map((cell) => {
    if (cell.startsWith(':') && cell.endsWith(':')) {
      return 'center'
    }
    if (cell.endsWith(':')) {
      return 'right'
    }
    return 'left'
  })
}

const LIST_ITEM_PATTERN = /^(\s*)([-*]|\d+\.)\s+(.*)$/

function isBlockBoundary(line: string): boolean {
  const trimmed = line.trim()
  return (
    trimmed === '' ||
    /^#{1,6}\s+/.test(trimmed) ||
    /^`{3,}/.test(trimmed) ||
    /^(-{3,}|\*{3,})$/.test(trimmed) ||
    /^>\s?/.test(trimmed) ||
    LIST_ITEM_PATTERN.test(line)
  )
}

function parseListBlock(
  lines: readonly string[],
  startIndex: number,
  baseIndent: number,
): { list: ListNode; nextIndex: number } {
  const firstMatch = LIST_ITEM_PATTERN.exec(lines[startIndex] ?? '')
  const ordered = firstMatch ? /^\d+\.$/.test(firstMatch[2]!) : false
  const items: ListItem[] = []
  let index = startIndex

  while (index < lines.length) {
    const line = lines[index] ?? ''
    const match = LIST_ITEM_PATTERN.exec(line)
    if (!match) {
      break
    }
    const indent = match[1]!.length
    const isOrderedItem = /^\d+\.$/.test(match[2]!)
    if (indent < baseIndent || (indent === baseIndent && isOrderedItem !== ordered)) {
      break
    }
    if (indent > baseIndent) {
      const nested = parseListBlock(lines, index, indent)
      const previous = items.at(-1)
      if (previous) {
        previous.children = nested.list
      }
      index = nested.nextIndex
      continue
    }

    const firstLine = match[3]!.trim()
    const itemLines = firstLine ? [firstLine] : []
    index += 1
    while (index < lines.length && firstLine !== '') {
      const cont = lines[index] ?? ''
      if (cont.trim() === '' || isBlockBoundary(cont)) {
        break
      }
      itemLines.push(cont.trim())
      index += 1
    }
    items.push({ content: parseInline(itemLines.join(' ')) })
  }

  return { list: { type: 'list', ordered, items }, nextIndex: index }
}

export function parseMarkdownDocument(markdown: string): ParsedDocument {
  const lines = markdown.replace(/\r\n/g, '\n').split('\n')
  const blocks: BlockNode[] = []
  const toc: DocumentTocEntry[] = []
  let index = 0
  let headingCounter = 0

  while (index < lines.length) {
    const line = lines[index] ?? ''
    const trimmed = line.trim()

    if (trimmed === '') {
      index += 1
      continue
    }

    const fenceMatch = /^(`{3,})([^\s`]*)/.exec(trimmed)
    if (fenceMatch) {
      const fence = fenceMatch[1]!
      const language = fenceMatch[2] || undefined
      const closePattern = new RegExp(`^\`{${fence.length},}\\s*$`)
      const codeLines: string[] = []
      index += 1
      while (index < lines.length && !closePattern.test((lines[index] ?? '').trim())) {
        codeLines.push(lines[index] ?? '')
        index += 1
      }
      index += 1
      blocks.push(
        language
          ? { type: 'code', language, content: codeLines.join('\n') }
          : { type: 'code', content: codeLines.join('\n') },
      )
      continue
    }

    const headingMatch = /^(#{1,6})\s+(.+)$/.exec(trimmed)
    if (headingMatch) {
      const level = headingMatch[1]!.length as HeadingLevel
      const children = parseInline(headingMatch[2]!.trim())
      headingCounter += 1
      const id = `section-${headingCounter}`
      blocks.push({ type: 'heading', level, id, children })
      toc.push({ id, level, title: extractPlainText(children) })
      index += 1
      continue
    }

    if (/^(-{3,}|\*{3,})$/.test(trimmed)) {
      blocks.push({ type: 'divider' })
      index += 1
      continue
    }

    if (trimmed.startsWith('>')) {
      const quoteLines: string[] = []
      while (index < lines.length && (lines[index] ?? '').trim().startsWith('>')) {
        quoteLines.push((lines[index] ?? '').trim().replace(/^>\s?/, ''))
        index += 1
      }
      blocks.push({ type: 'blockquote', children: parseInline(quoteLines.join(' ')) })
      continue
    }

    const nextLine = lines[index + 1] ?? ''
    const alignments = trimmed.includes('|') ? parseTableAlignments(nextLine) : null
    if (alignments) {
      const headers = splitTableRow(trimmed).map((cell) => parseInline(cell))
      index += 2
      const rows: InlineNode[][][] = []
      while (index < lines.length) {
        const rowLine = (lines[index] ?? '').trim()
        if (!rowLine.includes('|') || rowLine === '') {
          break
        }
        rows.push(splitTableRow(rowLine).map((cell) => parseInline(cell)))
        index += 1
      }
      blocks.push({ type: 'table', alignments, headers, rows })
      continue
    }

    const listMatch = LIST_ITEM_PATTERN.exec(line)
    if (listMatch) {
      const { list, nextIndex } = parseListBlock(lines, index, listMatch[1]!.length)
      blocks.push(list)
      index = nextIndex
      continue
    }

    const paragraphLines: string[] = []
    while (index < lines.length) {
      const current = lines[index] ?? ''
      const currentNext = lines[index + 1] ?? ''
      if (isBlockBoundary(current)) {
        break
      }
      if (current.trim().includes('|') && parseTableAlignments(currentNext)) {
        break
      }
      paragraphLines.push(current.trim())
      index += 1
    }
    if (paragraphLines.length > 0) {
      blocks.push({ type: 'paragraph', children: parseInline(paragraphLines.join(' ')) })
    }
  }

  return { blocks, toc }
}
