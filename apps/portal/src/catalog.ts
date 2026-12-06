import * as React from 'react'
import mh2ndgManifest from '../../../content/games/mh2ndg/manifest.json'
import type { DictionaryEntry, LoadedChapterWork, WorkManifest } from './ChapterWorkView'

export type WorkCategory = 'book' | 'game' | 'curriculum'

export const WORK_CATEGORIES: readonly WorkCategory[] = ['book', 'game', 'curriculum']

export const WORK_CATEGORY_LABELS: Readonly<Record<WorkCategory, string>> = {
  book: '書籍・読書ガイド',
  game: 'ゲーム',
  curriculum: 'カリキュラム',
}

export interface WorkViewProps {
  readonly onRecallAvailabilityChange: (available: boolean) => void
}

export interface GuideEntry {
  readonly id: string
  readonly title: string
  readonly subtitle: string
  readonly level: string
  readonly markdown: string
}

export interface WorkDefinition {
  readonly id: string
  readonly category: WorkCategory
  readonly title: string
  readonly subtitle: string
  readonly level: string
  readonly meta: string
  readonly defaultRecallAvailable: boolean
  readonly component: React.LazyExoticComponent<React.ComponentType<WorkViewProps>>
}

export function createLazyGuideWork(
  meta: Omit<GuideEntry, 'markdown'>,
  loadMarkdown: () => Promise<{ default: string }>,
): React.LazyExoticComponent<React.ComponentType<WorkViewProps>> {
  return React.lazy(async () => {
    const [{ GuideReaderView }, markdownModule] = await Promise.all([
      import('./GuideReaderView'),
      loadMarkdown(),
    ])
    const guide: GuideEntry = { ...meta, markdown: markdownModule.default }
    const BoundGuideView: React.ComponentType<WorkViewProps> = (props) =>
      React.createElement(GuideReaderView, { guide, ...props })
    return { default: BoundGuideView }
  })
}

export function createLazyChapterWork(
  loadWork: () => Promise<LoadedChapterWork>,
): React.LazyExoticComponent<React.ComponentType<WorkViewProps>> {
  return React.lazy(async () => {
    const [{ ChapterWorkView }, work] = await Promise.all([
      import('./ChapterWorkView'),
      loadWork(),
    ])
    const BoundChapterWorkView: React.ComponentType<WorkViewProps> = (props) =>
      React.createElement(ChapterWorkView, { work, ...props })
    return { default: BoundChapterWorkView }
  })
}

export interface ChapterWorkRegistration {
  readonly manifest: WorkManifest
  readonly meta?: string
  readonly defaultRecallAvailable: boolean
  readonly loadContent: () => Promise<Omit<LoadedChapterWork, 'manifest'>>
}

export function defineChapterWork({
  manifest,
  meta,
  defaultRecallAvailable,
  loadContent,
}: ChapterWorkRegistration): WorkDefinition {
  return {
    id: manifest.id,
    category: manifest.category,
    title: manifest.title,
    subtitle: manifest.subtitle,
    level: manifest.level,
    meta: meta ?? `全${manifest.chapters.length}章`,
    defaultRecallAvailable,
    component: createLazyChapterWork(async () => ({
      manifest,
      ...(await loadContent()),
    })),
  }
}

const mh2ndgChapterLoaders = import.meta.glob<string>(
  '../../../content/games/mh2ndg/chapters/*.md',
  { query: '?raw', import: 'default' },
)

async function loadChapterMap(
  loaders: Record<string, () => Promise<string>>,
): Promise<Record<string, string>> {
  const entries = await Promise.all(
    Object.entries(loaders).map(async ([rawPath, load]) => {
      const markerIndex = rawPath.lastIndexOf('chapters/')
      const key = markerIndex >= 0 ? rawPath.slice(markerIndex) : rawPath
      return [key, await load()] as const
    }),
  )
  return Object.fromEntries(entries)
}

const LazyCurriculumView = React.lazy(async () => {
  const { CurriculumView } = await import('./CurriculumView')
  return { default: CurriculumView }
})

export const WORKS: readonly WorkDefinition[] = [
  {
    id: 'namiya-n2',
    category: 'book',
    title: 'ナミヤ雑貨店の奇蹟',
    subtitle: '読書手引き・語彙・人物相関総覧',
    level: 'JLPT N2',
    meta: '全5章・重要語彙カード',
    defaultRecallAvailable: false,
    component: createLazyGuideWork(
      {
        id: 'namiya-n2',
        title: 'ナミヤ雑貨店の奇蹟',
        subtitle: '読書手引き・語彙・人物相関総覧',
        level: 'JLPT N2',
      },
      () => import('../../../library/namiya_n2_reading_guide.md?raw'),
    ),
  },
  defineChapterWork({
    manifest: mh2ndgManifest as WorkManifest,
    meta: `全${mh2ndgManifest.chapters.length}章・ポップアップ辞書`,
    defaultRecallAvailable: true,
    loadContent: async () => {
      const [dictMod, chaptersByFile] = await Promise.all([
        import('../../../content/games/mh2ndg/dictionary.json'),
        loadChapterMap(mh2ndgChapterLoaders),
      ])
      return {
        dictionary: dictMod.default as Record<string, DictionaryEntry>,
        chaptersByFile,
      }
    },
  }),
  {
    id: 'n3-grammar',
    category: 'curriculum',
    title: 'JLPT N3 文法',
    subtitle: '単元別レッスン・確認クイズ・類義表現マトリクス',
    level: 'JLPT N3',
    meta: '全12単元・類義表現12表',
    defaultRecallAvailable: true,
    component: LazyCurriculumView,
  },
]

const WORKS_BY_ID = new Map<string, WorkDefinition>(WORKS.map((work) => [work.id, work]))

const LEGACY_VIEW_TO_WORK_ID: Readonly<Record<string, string>> = {
  guide: 'namiya-n2',
  mh2ndg: 'mh2ndg',
  curriculum: 'n3-grammar',
}

export function resolveWorkFromSearch(search: string): WorkDefinition | undefined {
  const params = new URLSearchParams(search)
  const workId = params.get('work')
  if (workId) {
    return WORKS_BY_ID.get(workId)
  }
  const legacyView = params.get('view')
  if (legacyView) {
    const mappedId = LEGACY_VIEW_TO_WORK_ID[legacyView]
    if (mappedId) {
      return WORKS_BY_ID.get(mappedId)
    }
  }
  return undefined
}
