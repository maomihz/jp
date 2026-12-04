import namiyaGuideMarkdown from '../../../library/namiya_n2_reading_guide.md?raw'

export type ContentCategory = 'guide' | 'curriculum' | 'media'

export interface GuideEntry {
  id: string
  title: string
  subtitle: string
  level: string
  category: 'guide'
  markdown: string
}

export interface PlatformModule {
  id: string
  title: string
  subtitle: string
  category: ContentCategory
  status: 'integrated' | 'external'
  path: string
}

export const GUIDES: readonly GuideEntry[] = [
  {
    id: 'namiya-n2',
    title: 'ナミヤ雑貨店の奇蹟',
    subtitle: 'N2 読書手引き・語彙・人物相関総覧',
    level: 'JLPT N2',
    category: 'guide',
    markdown: namiyaGuideMarkdown,
  },
]

export const PLATFORM_MODULES: readonly PlatformModule[] = [
  {
    id: 'namiya-n2',
    title: 'ナミヤ雑貨店の奇蹟 — 読書手引き',
    subtitle: 'Pre-reading guide with toggleable furigana, character index, chronology, and N2 vocabulary.',
    category: 'guide',
    status: 'integrated',
    path: 'library/namiya_n2_reading_guide.md',
  },
  {
    id: 'renshuu-n3',
    title: 'Renshuu N3 Grammar Companion',
    subtitle: 'Full JLPT N3 curriculum, synonym matrices, quizzes, and Markdown/EPUB 3.3 compiler.',
    category: 'curriculum',
    status: 'external',
    path: 'renshuu-n3-companion/',
  },
  {
    id: 'podcasts',
    title: 'Japanese Podcast Archiver',
    subtitle: 'RSS archival, metadata standardization, and integrity verification for Japanese podcasts.',
    category: 'media',
    status: 'external',
    path: 'podcasts/',
  },
]
