import namiyaGuideMarkdown from '../../../library/namiya_n2_reading_guide.md?raw'
import podcastStandardMarkdown from '../../../podcasts/METADATA_STANDARD.md?raw'

export type ContentCategory = 'guide' | 'curriculum' | 'media'

export interface GuideEntry {
  id: string
  title: string
  subtitle: string
  level: string
  category: ContentCategory
  markdown: string
}

export interface PlatformModule {
  id: string
  title: string
  subtitle: string
  category: ContentCategory
  guideId?: string
  href?: string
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
  {
    id: 'podcast-standard',
    title: 'Podcast Metadata Standard',
    subtitle: 'Tagging, file naming, and archival verification spec',
    level: 'Spec',
    category: 'media',
    markdown: podcastStandardMarkdown,
  },
]

export const PLATFORM_MODULES: readonly PlatformModule[] = [
  {
    id: 'namiya-n2',
    title: 'ナミヤ雑貨店の奇蹟 — 読書手引き',
    subtitle: 'Pre-reading guide with toggleable furigana, character index, chronology, and N2 vocabulary.',
    category: 'guide',
    guideId: 'namiya-n2',
    path: 'library/namiya_n2_reading_guide.md',
  },
  {
    id: 'renshuu-n3',
    title: 'Renshuu N3 Grammar Companion',
    subtitle: 'Full JLPT N3 curriculum, synonym matrices, quizzes, and study guide web app.',
    category: 'curriculum',
    href: './renshuu-n3/',
    path: 'renshuu-n3-companion/',
  },
  {
    id: 'podcast-standard',
    title: 'Japanese Podcast Archiver',
    subtitle: 'RSS archival, metadata standardization, and integrity verification for Japanese podcasts.',
    category: 'media',
    guideId: 'podcast-standard',
    path: 'podcasts/',
  },
]
