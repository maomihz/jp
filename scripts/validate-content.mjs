import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const VALID_CATEGORIES = new Set(['book', 'game', 'curriculum'])

const PIPE_RUBY_SOURCE = '｜([^｜\\n【】{}《》]+)[【{《]([^】}》\\n]+)[】}》]'
const KANJI_RUBY_SOURCE = '([\\u4E00-\\u9FFF\\u3400-\\u4DBF々ヶヵ]+)[【{《]([^】}》\\n]+)[】}》]'
const BRACE_PIPE_RUBY_SOURCE = '\\{([^|\\n{}]+)\\|([^}\\n]+)\\}'
const TOKEN_SOURCE = '\\[\\[(?:(v|g):)?([^\\]|]+)(?:\\|([^\\]]+))?\\]\\]'

const RUBY_PATTERN = new RegExp(
  `${PIPE_RUBY_SOURCE}|${KANJI_RUBY_SOURCE}|${BRACE_PIPE_RUBY_SOURCE}`,
  'g',
)
const TOKEN_PATTERN = new RegExp(TOKEN_SOURCE, 'g')

function isPlainObject(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isNonEmptyString(value) {
  return typeof value === 'string' && value.trim().length > 0
}

function stripInlineAnnotations(line, resolveTokenSurface) {
  return line
    .split(/(`[^`\n]+`)/)
    .map((segment, index) => {
      if (index % 2 === 1) {
        return segment
      }
      const withoutTokens = segment.replace(
        TOKEN_PATTERN,
        (_match, _prefix, id, surface) => surface ?? resolveTokenSurface?.(id) ?? id,
      )
      return withoutTokens.replace(
        RUBY_PATTERN,
        (_match, pipeBase, _pipeReading, kanjiBase, _kanjiReading, braceBase) =>
          pipeBase ?? kanjiBase ?? braceBase ?? '',
      )
    })
    .join('')
}

export function stripAnnotations(markdown, resolveTokenSurface) {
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

    parts[index] = stripInlineAnnotations(line, resolveTokenSurface)
  }

  return parts.join('')
}

function createSurfaceResolver(dictionary) {
  if (!dictionary) {
    return undefined
  }
  return (id) => {
    const entry = dictionary[id]
    if (!entry || !isNonEmptyString(entry.kanji)) {
      return undefined
    }
    return stripInlineAnnotations(entry.kanji.replace(/^〜/, ''))
  }
}

export function validateDictionaryData(data, fileLabel) {
  const errors = []
  if (!isPlainObject(data)) {
    return { errors: [`${fileLabel}: dictionary must be a JSON object`], dictionary: null }
  }

  const requiredFields = ['id', 'kanji', 'kana', 'meaning', 'level', 'example']
  for (const [key, entry] of Object.entries(data)) {
    if (!isPlainObject(entry)) {
      errors.push(`${fileLabel}: entry "${key}" must be an object`)
      continue
    }
    if (entry.id !== key) {
      errors.push(`${fileLabel}: entry "${key}" has mismatched id "${String(entry.id)}"`)
    }
    for (const field of requiredFields) {
      if (!isNonEmptyString(entry[field])) {
        errors.push(`${fileLabel}: entry "${key}" is missing non-empty "${field}"`)
      }
    }
  }

  return { errors, dictionary: data }
}

function validateManifestData(data, workDir, fileLabel) {
  const errors = []
  if (!isPlainObject(data)) {
    return { errors: [`${fileLabel}: manifest must be a JSON object`], manifest: null }
  }

  for (const field of ['id', 'title', 'subtitle', 'level']) {
    if (!isNonEmptyString(data[field])) {
      errors.push(`${fileLabel}: missing non-empty "${field}"`)
    }
  }

  if (!VALID_CATEGORIES.has(data.category)) {
    errors.push(
      `${fileLabel}: invalid category "${String(data.category)}" (expected book, game, or curriculum)`,
    )
  }

  if (data.badge !== undefined && !isNonEmptyString(data.badge)) {
    errors.push(`${fileLabel}: optional "badge" must be a non-empty string`)
  }

  if (!Array.isArray(data.chapters) || data.chapters.length === 0) {
    errors.push(`${fileLabel}: "chapters" must be a non-empty array`)
    return { errors, manifest: null }
  }

  const seenChapterIds = new Set()
  const resolvedWorkDir = path.resolve(workDir)
  const referencedFiles = new Set()

  for (let index = 0; index < data.chapters.length; index += 1) {
    const chapter = data.chapters[index]
    const prefix = `${fileLabel}: chapters[${index}]`
    if (!isPlainObject(chapter)) {
      errors.push(`${prefix} must be an object`)
      continue
    }
    if (!isNonEmptyString(chapter.id)) {
      errors.push(`${prefix} is missing non-empty "id"`)
    } else if (seenChapterIds.has(chapter.id)) {
      errors.push(`${prefix} has duplicate chapter id "${chapter.id}"`)
    } else {
      seenChapterIds.add(chapter.id)
    }
    if (!isNonEmptyString(chapter.title)) {
      errors.push(`${prefix} is missing non-empty "title"`)
    }
    if (chapter.subtitle !== undefined && typeof chapter.subtitle !== 'string') {
      errors.push(`${prefix} optional "subtitle" must be a string`)
    }
    if (chapter.summary !== undefined && typeof chapter.summary !== 'string') {
      errors.push(`${prefix} optional "summary" must be a string`)
    }
    if (!isNonEmptyString(chapter.file)) {
      errors.push(`${prefix} is missing non-empty "file"`)
      continue
    }
    if (path.isAbsolute(chapter.file) || !chapter.file.endsWith('.md')) {
      errors.push(`${prefix} "file" must be a relative .md path (got "${chapter.file}")`)
      continue
    }
    const targetPath = path.resolve(resolvedWorkDir, chapter.file)
    if (!targetPath.startsWith(`${resolvedWorkDir}${path.sep}`)) {
      errors.push(`${prefix} "file" escapes work directory ("${chapter.file}")`)
      continue
    }
    if (!fs.existsSync(targetPath)) {
      errors.push(`${prefix} references missing file "${chapter.file}"`)
      continue
    }
    referencedFiles.add(targetPath)
  }

  const chaptersDir = path.join(resolvedWorkDir, 'chapters')
  if (fs.existsSync(chaptersDir) && fs.statSync(chaptersDir).isDirectory()) {
    for (const entry of fs.readdirSync(chaptersDir, { withFileTypes: true })) {
      if (entry.isFile() && entry.name.endsWith('.md')) {
        const candidatePath = path.resolve(chaptersDir, entry.name)
        if (!referencedFiles.has(candidatePath)) {
          errors.push(
            `${fileLabel}: chapter file "chapters/${entry.name}" is not listed in manifest.json`,
          )
        }
      }
    }
  }

  return { errors, manifest: data }
}

export function validateChapterMarkdown({ markdown, fileLabel, dictionary }) {
  const errors = []
  let tokenCount = 0
  const lines = markdown.replace(/\r\n/g, '\n').split('\n')
  let fenceClosePattern = null

  for (let lineIndex = 0; lineIndex < lines.length; lineIndex += 1) {
    const lineNumber = lineIndex + 1
    const line = lines[lineIndex]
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

    const segments = line.split(/(`[^`\n]+`)/)
    for (let segIndex = 0; segIndex < segments.length; segIndex += 2) {
      const segment = segments[segIndex]
      const tokenRegex = new RegExp(TOKEN_PATTERN.source, 'g')
      let match = tokenRegex.exec(segment)
      while (match !== null) {
        tokenCount += 1
        const [, , rawId, surface] = match
        const id = rawId.trim()
        if (!id || id !== rawId) {
          errors.push(`${fileLabel}:${lineNumber}: malformed token id "${rawId}"`)
        } else if (!dictionary || !Object.prototype.hasOwnProperty.call(dictionary, id)) {
          errors.push(`${fileLabel}:${lineNumber}: unknown dictionary token id "${id}"`)
        }
        if (surface !== undefined && surface.trim().length === 0) {
          errors.push(`${fileLabel}:${lineNumber}: token "${id}" has empty explicit surface`)
        }
        match = tokenRegex.exec(segment)
      }

      const withoutTokens = segment.replace(TOKEN_PATTERN, (_m, _p, id, surface) => surface ?? id)
      if (withoutTokens.includes('[[') || withoutTokens.includes(']]')) {
        errors.push(`${fileLabel}:${lineNumber}: malformed or unclosed wikilink token`)
      }

      const withoutRuby = withoutTokens.replace(
        RUBY_PATTERN,
        (_m, pipeBase, _pipeReading, kanjiBase, _kanjiReading, braceBase) =>
          pipeBase ?? kanjiBase ?? braceBase ?? '',
      )
      if (withoutRuby.includes('《') || withoutRuby.includes('》')) {
        errors.push(`${fileLabel}:${lineNumber}: malformed or unclosed Aozora ruby annotation`)
      }
      if (withoutRuby.includes('｜')) {
        errors.push(`${fileLabel}:${lineNumber}: stray ruby base delimiter "｜"`)
      }
    }
  }

  return { errors, tokenCount }
}

export function checkImmutability({
  currentMarkdown,
  baseMarkdown,
  currentDictionary,
  baseDictionary,
  fileLabel,
}) {
  const normalizedCurrent = stripAnnotations(
    currentMarkdown.replace(/\r\n/g, '\n'),
    createSurfaceResolver(currentDictionary),
  )
  const normalizedBase = stripAnnotations(
    baseMarkdown.replace(/\r\n/g, '\n'),
    createSurfaceResolver(baseDictionary),
  )

  if (normalizedCurrent === normalizedBase) {
    return null
  }

  const currentLines = normalizedCurrent.split('\n')
  const baseLines = normalizedBase.split('\n')
  const maxLines = Math.max(currentLines.length, baseLines.length)
  for (let index = 0; index < maxLines; index += 1) {
    if (currentLines[index] !== baseLines[index]) {
      return [
        `${fileLabel}:${index + 1}: stripped prose differs from base revision`,
        `  expected: ${JSON.stringify(baseLines[index] ?? '<EOF>')}`,
        `  actual:   ${JSON.stringify(currentLines[index] ?? '<EOF>')}`,
      ].join('\n')
    }
  }

  return `${fileLabel}: stripped prose differs from base revision`
}

function verifyGitRef(repoRoot, gitRef) {
  try {
    execFileSync('git', ['rev-parse', '--verify', `${gitRef}^{commit}`], {
      cwd: repoRoot,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    return true
  } catch {
    return false
  }
}

function readGitFileAtRef(repoRoot, gitRef, repoRelativePath) {
  try {
    return execFileSync('git', ['show', `${gitRef}:${repoRelativePath}`], {
      cwd: repoRoot,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    })
  } catch {
    return null
  }
}

export function validateWorkDirectory(workDir, { repoRoot } = {}) {
  const errors = []
  const resolvedWorkDir = path.resolve(workDir)
  const formatLabel = (targetPath) =>
    repoRoot ? path.relative(repoRoot, targetPath) : targetPath

  const manifestPath = path.join(resolvedWorkDir, 'manifest.json')
  if (!fs.existsSync(manifestPath)) {
    return {
      workId: null,
      chapterCount: 0,
      tokenCount: 0,
      chapterFiles: [],
      dictionary: null,
      errors: [`${formatLabel(workDir)}: missing manifest.json`],
    }
  }

  let parsedManifest
  try {
    parsedManifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'))
  } catch (error) {
    return {
      workId: null,
      chapterCount: 0,
      tokenCount: 0,
      chapterFiles: [],
      dictionary: null,
      errors: [`${formatLabel(manifestPath)}: invalid JSON (${error.message})`],
    }
  }

  const { errors: manifestErrors, manifest } = validateManifestData(
    parsedManifest,
    resolvedWorkDir,
    formatLabel(manifestPath),
  )
  errors.push(...manifestErrors)

  let dictionary = null
  const dictionaryPath = path.join(resolvedWorkDir, 'dictionary.json')
  if (fs.existsSync(dictionaryPath)) {
    try {
      const parsedDict = JSON.parse(fs.readFileSync(dictionaryPath, 'utf8'))
      const dictResult = validateDictionaryData(parsedDict, formatLabel(dictionaryPath))
      errors.push(...dictResult.errors)
      dictionary = dictResult.dictionary
    } catch (error) {
      errors.push(`${formatLabel(dictionaryPath)}: invalid JSON (${error.message})`)
    }
  }

  let tokenCount = 0
  const chapterFiles = []
  if (manifest) {
    for (const chapter of manifest.chapters) {
      if (!isNonEmptyString(chapter?.file) || path.isAbsolute(chapter.file)) {
        continue
      }
      const chapterPath = path.resolve(resolvedWorkDir, chapter.file)
      if (!chapterPath.startsWith(`${resolvedWorkDir}${path.sep}`) || !fs.existsSync(chapterPath)) {
        continue
      }
      chapterFiles.push(chapterPath)
      const markdown = fs.readFileSync(chapterPath, 'utf8')
      const chapterResult = validateChapterMarkdown({
        markdown,
        fileLabel: formatLabel(chapterPath),
        dictionary,
      })
      errors.push(...chapterResult.errors)
      tokenCount += chapterResult.tokenCount
    }
  }

  return {
    workId: manifest?.id ?? null,
    chapterCount: chapterFiles.length,
    tokenCount,
    chapterFiles,
    dictionary,
    errors,
  }
}

export function validateContentRoot(contentRoot, { repoRoot, checkImmutabilityRef } = {}) {
  const errors = []
  const resolvedRoot = path.resolve(contentRoot)
  if (!fs.existsSync(resolvedRoot) || !fs.statSync(resolvedRoot).isDirectory()) {
    return {
      workCount: 0,
      chapterCount: 0,
      tokenCount: 0,
      immutabilityChecked: 0,
      errors: [`Content root not found: ${resolvedRoot}`],
    }
  }

  const workDirs = []
  for (const categoryEntry of fs.readdirSync(resolvedRoot, { withFileTypes: true })) {
    if (!categoryEntry.isDirectory() || categoryEntry.name.startsWith('.') || categoryEntry.name === 'data') {
      continue
    }
    const categoryDir = path.join(resolvedRoot, categoryEntry.name)
    for (const slugEntry of fs.readdirSync(categoryDir, { withFileTypes: true })) {
      if (!slugEntry.isDirectory() || slugEntry.name.startsWith('.') || slugEntry.name === 'data') {
        continue
      }
      workDirs.push(path.join(categoryDir, slugEntry.name))
    }
  }

  if (workDirs.length === 0) {
    errors.push(`No works discovered under ${resolvedRoot}`)
  }

  if (checkImmutabilityRef && repoRoot && !verifyGitRef(repoRoot, checkImmutabilityRef)) {
    return {
      workCount: 0,
      chapterCount: 0,
      tokenCount: 0,
      immutabilityChecked: 0,
      errors: [`Invalid git ref for --check-immutability: "${checkImmutabilityRef}"`],
    }
  }

  const seenWorkIds = new Set()
  let totalChapters = 0
  let totalTokens = 0
  let immutabilityChecked = 0

  for (const workDir of workDirs.sort()) {
    const result = validateWorkDirectory(workDir, { repoRoot })
    errors.push(...result.errors)
    totalChapters += result.chapterCount
    totalTokens += result.tokenCount

    if (result.workId) {
      if (seenWorkIds.has(result.workId)) {
        errors.push(`Duplicate work id "${result.workId}" in ${workDir}`)
      } else {
        seenWorkIds.add(result.workId)
      }
    }

    if (checkImmutabilityRef && repoRoot) {
      const dictRelPath = path.relative(repoRoot, path.join(workDir, 'dictionary.json')).split(path.sep).join('/')
      const baseDictRaw = readGitFileAtRef(repoRoot, checkImmutabilityRef, dictRelPath)
      let baseDictionary = null
      if (baseDictRaw) {
        try {
          baseDictionary = JSON.parse(baseDictRaw)
        } catch {
          baseDictionary = null
        }
      }

      for (const chapterPath of result.chapterFiles) {
        const relPath = path.relative(repoRoot, chapterPath).split(path.sep).join('/')
        const baseMarkdown = readGitFileAtRef(repoRoot, checkImmutabilityRef, relPath)
        if (baseMarkdown === null) {
          continue
        }
        immutabilityChecked += 1
        const currentMarkdown = fs.readFileSync(chapterPath, 'utf8')
        const mismatch = checkImmutability({
          currentMarkdown,
          baseMarkdown,
          currentDictionary: result.dictionary,
          baseDictionary,
          fileLabel: relPath,
        })
        if (mismatch) {
          errors.push(mismatch)
        }
      }
    }
  }

  return {
    workCount: workDirs.length,
    chapterCount: totalChapters,
    tokenCount: totalTokens,
    immutabilityChecked,
    errors,
  }
}

function parseCliArgs(argv) {
  const options = {
    root: null,
    checkImmutabilityRef: null,
  }

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index]
    if (arg === '--root') {
      options.root = argv[index + 1] ?? null
      if (!options.root) {
        throw new Error('--root requires a directory path')
      }
      index += 1
    } else if (arg === '--check-immutability') {
      options.checkImmutabilityRef = argv[index + 1] ?? null
      if (!options.checkImmutabilityRef) {
        throw new Error('--check-immutability requires a git ref')
      }
      index += 1
    } else {
      throw new Error(`Unknown argument: ${arg}`)
    }
  }

  return options
}

function main() {
  const scriptPath = fileURLToPath(import.meta.url)
  const repoRoot = path.resolve(path.dirname(scriptPath), '..')
  const options = parseCliArgs(process.argv.slice(2))
  const contentRoot = options.root ? path.resolve(options.root) : path.join(repoRoot, 'content')

  const result = validateContentRoot(contentRoot, {
    repoRoot,
    checkImmutabilityRef: options.checkImmutabilityRef,
  })

  if (result.errors.length > 0) {
    for (const error of result.errors) {
      console.error(`ERROR: ${error}`)
    }
    console.error(`\nContent validation failed with ${result.errors.length} error(s).`)
    process.exit(1)
  }

  const immutabilityNote = options.checkImmutabilityRef
    ? `, ${result.immutabilityChecked} chapter(s) verified immutable vs ${options.checkImmutabilityRef}`
    : ''
  console.log(
    `Validated ${result.workCount} work(s), ${result.chapterCount} chapter(s), ${result.tokenCount} token(s)${immutabilityNote}.`,
  )
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    main()
  } catch (error) {
    console.error(`ERROR: ${error.message}`)
    process.exit(1)
  }
}
