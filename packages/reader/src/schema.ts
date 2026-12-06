export type TokenKind = 'vocab' | 'grammar'

export interface TextNode {
  type: 'text'
  content: string
}

export interface LineBreakNode {
  type: 'break'
}

export interface RubyNode {
  type: 'ruby'
  base: string
  reading: string
}

export interface TokenNode {
  type: 'token'
  id: string
  hasExplicitDisplay?: boolean
  children: InlineNode[]
}

export interface EmphasisNode {
  type: 'emphasis'
  style: 'strong' | 'em' | 'code'
  children: InlineNode[]
}

export type InlineNode = TextNode | LineBreakNode | RubyNode | TokenNode | EmphasisNode

export type HeadingLevel = 1 | 2 | 3 | 4 | 5 | 6

export interface HeadingNode {
  type: 'heading'
  level: HeadingLevel
  id: string
  children: InlineNode[]
}

export interface ParagraphNode {
  type: 'paragraph'
  children: InlineNode[]
}

export interface ListItem {
  content: InlineNode[]
  children?: ListNode
}

export interface ListNode {
  type: 'list'
  ordered: boolean
  items: ListItem[]
}

export interface BlockquoteNode {
  type: 'blockquote'
  children: InlineNode[]
}

export interface CodeBlockNode {
  type: 'code'
  language?: string
  content: string
}

export type TableAlignment = 'left' | 'center' | 'right'

export interface TableNode {
  type: 'table'
  alignments: TableAlignment[]
  headers: InlineNode[][]
  rows: InlineNode[][][]
}

export interface DividerNode {
  type: 'divider'
}

export type BlockNode =
  | HeadingNode
  | ParagraphNode
  | ListNode
  | BlockquoteNode
  | CodeBlockNode
  | TableNode
  | DividerNode

export interface DocumentTocEntry {
  id: string
  level: HeadingLevel
  title: string
}

export interface ParsedDocument {
  blocks: BlockNode[]
  toc: DocumentTocEntry[]
}

export type ReaderFontSize = 'sm' | 'md' | 'lg'
export type ReaderTheme = 'light' | 'dark'
export type FuriganaMode = 'on' | 'peek' | 'off'
export type RecallMode = 'show' | 'blur'

export interface ReaderPreferences {
  showFurigana: boolean
  furiganaMode: FuriganaMode
  recallMode: RecallMode
  fontSize: ReaderFontSize
  theme: ReaderTheme
}

export interface ReaderActions {
  onTokenSelect?: (node: TokenNode) => void
  renderTokenPopover?: (node: TokenNode, close: () => void) => React.ReactNode
  resolveTokenDisplay?: (node: TokenNode) => readonly InlineNode[] | undefined
  resolveTokenKind?: (node: TokenNode) => TokenKind | undefined
}
