export interface VocabItem {
  id: string
  kanji: string
  kana: string
  meaning: string
  level: string // e.g., 'N3', 'N2', 'N1', or 'Game Term'
  example: string
}

export interface Paragraph {
  id: string
  text: string // Uses syntax like "クエストに出発する前の準備段階では、まずアイテムボックスである[[あずかりじょ]]から..."
}

export interface Chapter {
  id: string
  title: string
  englishTitle: string
  contextSummary: string
  paragraphs: Paragraph[]
}

export interface ContentData {
  vocabDict: Record<string, VocabItem>
  chapters: Chapter[]
}
