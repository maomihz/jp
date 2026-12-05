import { extractPlainText } from '@jp/reader'
import type { BlockNode, InlineNode, ListNode, ParsedDocument } from '@jp/reader'

export interface VocabField {
  label: string
  nodes: readonly InlineNode[]
  nested?: ListNode
}

export interface GuideVocabEntry {
  id: string
  categoryId: string
  categoryTitle: string
  termNodes: readonly InlineNode[]
  termText: string
  fields: VocabField[]
  searchableText: string
}

function splitFieldLabel(nodes: readonly InlineNode[]): { label: string; rest: InlineNode[] } | null {
  const first = nodes[0]
  if (!first || first.type !== 'emphasis' || first.style !== 'strong') {
    return null
  }
  const rawLabel = extractPlainText(first.children).replace(/[：:]\s*$/, '').trim()
  if (!rawLabel) {
    return null
  }
  const rest = nodes.slice(1)
  if (rest[0]?.type === 'text') {
    const trimmed = rest[0].content.replace(/^\s+/, '')
    if (trimmed) {
      rest[0] = { type: 'text', content: trimmed }
    } else {
      rest.shift()
    }
  }
  return { label: rawLabel, rest }
}

export function extractGuideVocab(document: ParsedDocument): GuideVocabEntry[] {
  const entries: GuideVocabEntry[] = []
  let inVocabChapter = false
  let categoryId = ''
  let categoryTitle = ''

  for (let i = 0; i < document.blocks.length; i += 1) {
    const block: BlockNode = document.blocks[i]!
    if (block.type === 'heading' && block.level === 2) {
      const title = extractPlainText(block.children)
      if (title.includes('第5章')) {
        inVocabChapter = true
        continue
      }
      if (inVocabChapter) {
        break
      }
    }

    if (!inVocabChapter) {
      continue
    }

    if (block.type === 'heading' && block.level === 3) {
      categoryId = block.id
      categoryTitle = extractPlainText(block.children)
      continue
    }

    if (block.type === 'heading' && block.level === 4) {
      const termText = extractPlainText(block.children)
      const nextBlock = document.blocks[i + 1]
      const fields: VocabField[] = []
      const searchParts = [termText, categoryTitle]

      if (nextBlock?.type === 'list') {
        for (const item of nextBlock.items) {
          const parsed = splitFieldLabel(item.content)
          if (parsed) {
            fields.push({
              label: parsed.label,
              nodes: parsed.rest,
              ...(item.children ? { nested: item.children } : {}),
            })
            searchParts.push(parsed.label, extractPlainText(parsed.rest))
          } else {
            fields.push({
              label: 'メモ',
              nodes: item.content,
              ...(item.children ? { nested: item.children } : {}),
            })
            searchParts.push(extractPlainText(item.content))
          }
          if (item.children) {
            for (const subItem of item.children.items) {
              searchParts.push(extractPlainText(subItem.content))
            }
          }
        }
      }

      entries.push({
        id: block.id,
        categoryId,
        categoryTitle,
        termNodes: block.children,
        termText,
        fields,
        searchableText: searchParts.join(' ').toLowerCase(),
      })
    }
  }

  return entries
}
