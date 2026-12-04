import namiyaGuideMarkdown from '../../../library/namiya_n2_reading_guide.md?raw'

export interface GuideEntry {
  id: string
  title: string
  subtitle: string
  level: string
  markdown: string
}

export const GUIDES: readonly GuideEntry[] = [
  {
    id: 'namiya-n2',
    title: 'ナミヤ雑貨店の奇蹟',
    subtitle: 'N2 読書手引き・語彙・人物相関総覧',
    level: 'JLPT N2',
    markdown: namiyaGuideMarkdown,
  },
]
