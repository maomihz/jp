export const PIPE_RUBY_SOURCE = '｜([^｜\\n{}《》\\[\\]]+)《([^《》\\n]+)》'
export const KANJI_RUBY_SOURCE = '([\\u4E00-\\u9FFF\\u3400-\\u4DBF々ヶヵ]+)《([^《》\\n]+)》'
export const BRACE_PIPE_RUBY_SOURCE = '\\{([^|\\n{}]+)\\|([^}\\n]+)\\}'
export const TOKEN_SOURCE = '\\[\\[([^\\]|]+)(?:\\|([^\\]]+))?\\]\\]'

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
    (_match, pipeBase, _pipeReading, kanjiBase, _kanjiReading, braceBase) =>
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
          _pipeReading,
          kanjiBase,
          _kanjiReading,
          braceBase,
          _braceReading,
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
