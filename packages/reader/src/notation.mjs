export const PAIRED_READING_SOURCE =
  '(?:《([^《》\\n]+)》|【([^【】\\n]+)】|\\{([^|{}\\n]+)\\})'
export const PIPE_RUBY_SOURCE = `｜([^｜\\n【】{}《》\\[\\]]+)${PAIRED_READING_SOURCE}`
export const KANJI_RUBY_SOURCE = `([\\u4E00-\\u9FFF\\u3400-\\u4DBF々ヶヵ]+)${PAIRED_READING_SOURCE}`
export const BRACE_PIPE_RUBY_SOURCE = '\\{([^|\\n{}]+)\\|([^}\\n]+)\\}'
export const TOKEN_SOURCE = '\\[\\[(?:(v|g):)?([^\\]|]+)(?:\\|([^\\]]+))?\\]\\]'

export const RUBY_PATTERN = new RegExp(
  `${PIPE_RUBY_SOURCE}|${KANJI_RUBY_SOURCE}|${BRACE_PIPE_RUBY_SOURCE}`,
  'g',
)
export const RUBY_OR_TOKEN_PATTERN = new RegExp(
  `${PIPE_RUBY_SOURCE}|${KANJI_RUBY_SOURCE}|${BRACE_PIPE_RUBY_SOURCE}|${TOKEN_SOURCE}`,
  'g',
)
export const TOKEN_PATTERN = new RegExp(TOKEN_SOURCE, 'g')

export function stripRubyOnly(text) {
  return text.replace(
    RUBY_PATTERN,
    (_match, pipeBase, _p1, _p2, _p3, kanjiBase, _k1, _k2, _k3, braceBase) =>
      pipeBase ?? kanjiBase ?? braceBase ?? '',
  )
}

export function stripInlineAnnotations(line, options) {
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
          pipeBase,
          _p1,
          _p2,
          _p3,
          kanjiBase,
          _k1,
          _k2,
          _k3,
          braceBase,
          _braceReading,
          _tokenPrefix,
          tokenId,
          tokenSurface,
        ) => {
          if (tokenId !== undefined) {
            return stripRubyOnly(
              tokenSurface ?? options?.resolveTokenSurface?.(tokenId) ?? tokenId,
            )
          }
          return pipeBase ?? kanjiBase ?? braceBase ?? ''
        },
      )
    })
    .join('')
}

export function stripAnnotations(markdown, options) {
  const parts = markdown.split(/(\r?\n)/)
  let fenceClosePattern = null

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
      fenceClosePattern = new RegExp(`^\`{${fenceMatch[1].length},}\\s*$`)
      continue
    }

    parts[index] = stripInlineAnnotations(line, options)
  }

  return parts.join('')
}
