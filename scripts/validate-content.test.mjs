import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  checkImmutability,
  stripAnnotations,
  validateChapterMarkdown,
  validateDictionaryData,
} from './validate-content.mjs'

const SAMPLE_DICTIONARY = {
  nojo: {
    id: 'nojo',
    kanji: '農場',
    kana: 'のうじょう',
    meaning: 'Farm.',
    level: 'N3',
    example: '農場で素材を集める。',
  },
  nichigainai: {
    id: 'nichigainai',
    kanji: '〜に違いない',
    kana: '〜にちがいない',
    meaning: 'Must be.',
    level: 'N3 Grammar',
    example: '役立つに違いない。',
  },
}

describe('validateChapterMarkdown', () => {
  it('accepts valid ruby, dictionary tokens, and code spans containing literal brackets', () => {
    const markdown = [
      'ポッケ[[nojo]]では｜採掘《さいくつ》や採取《さいしゅ》ができる。',
      '強敵[[nichigainai|に違《ちが》いありません]]。',
      'コード例 `[[unresolved]] 漢字《unclosed` は無視される。',
      '```txt',
      '[[also-ignored]] 漢字《unclosed',
      '```',
    ].join('\n')

    const result = validateChapterMarkdown({
      markdown,
      fileLabel: 'chapters/01.md',
      dictionary: SAMPLE_DICTIONARY,
    })

    assert.deepEqual(result.errors, [])
    assert.equal(result.tokenCount, 2)
  })

  it('reports unknown dictionary tokens, unclosed tokens, mismatched delimiters, and broken token+ruby combinations', () => {
    const markdown = [
      '不明な語[[missing-id]]がある。',
      '閉じていない[[nojo がある。',
      '閉じていない漢字《かんじ がある。',
      '余分な｜区切りがある。',
      '不一致の括弧漢字《かんじ}がある。',
      'トークン外ルビ[[nojo|農場]]《のうじょう》は不可。',
      'トークン囲み｜[[nojo]]《のうじょう》も不可。',
    ].join('\n')

    const result = validateChapterMarkdown({
      markdown,
      fileLabel: 'chapters/bad.md',
      dictionary: SAMPLE_DICTIONARY,
    })

    assert.equal(result.errors.length, 8)
    assert.match(result.errors[0], /chapters\/bad\.md:1: unknown dictionary token id "missing-id"/)
    assert.match(result.errors[1], /chapters\/bad\.md:2: malformed or unclosed wikilink token/)
    assert.match(result.errors[2], /chapters\/bad\.md:3: malformed or unclosed Aozora ruby/)
    assert.match(result.errors[3], /chapters\/bad\.md:4: stray ruby base delimiter/)
    assert.match(result.errors[4], /chapters\/bad\.md:5: malformed or unclosed Aozora ruby/)
    assert.match(result.errors[5], /chapters\/bad\.md:6: malformed or unclosed Aozora ruby/)
    assert.match(result.errors[6], /chapters\/bad\.md:7: malformed or unclosed Aozora ruby/)
    assert.match(result.errors[7], /chapters\/bad\.md:7: stray ruby base delimiter/)
  })

  it('preserves kanji immediately before {base|reading}', () => {
    assert.equal(stripAnnotations('私{一人暮|ひとりぐ}らし'), '私一人暮らし')
  })
})

describe('validateDictionaryData', () => {
  it('flags mismatched entry ids and missing required fields', () => {
    const result = validateDictionaryData(
      {
        valid: { ...SAMPLE_DICTIONARY.nojo, id: 'valid' },
        broken: {
          id: 'wrong-id',
          kanji: '語彙',
          kana: '',
          meaning: 'Vocabulary',
          level: 'N2',
          example: '語彙を増やす。',
        },
      },
      'dictionary.json',
    )

    assert.equal(result.errors.length, 2)
    assert.match(result.errors[0], /mismatched id "wrong-id"/)
    assert.match(result.errors[1], /missing non-empty "kana"/)
  })
})

describe('checkImmutability and stripAnnotations', () => {
  it('passes when annotations are layered onto native prose without altering characters', () => {
    const baseMarkdown = 'ポッケ農場では採掘ができる。\n役立つに違いない。'
    const annotatedMarkdown =
      'ポッケ[[nojo]]では｜採掘《さいくつ》ができる。\n役立つ[[nichigainai]]。'

    assert.equal(
      stripAnnotations(annotatedMarkdown, {
        resolveTokenSurface: (id) => SAMPLE_DICTIONARY[id]?.kanji.replace(/^〜/, ''),
      }),
      baseMarkdown,
    )

    const mismatch = checkImmutability({
      currentMarkdown: annotatedMarkdown,
      baseMarkdown,
      currentDictionary: SAMPLE_DICTIONARY,
      baseDictionary: null,
      fileLabel: 'chapters/01.md',
    })
    assert.equal(mismatch, null)
  })

  it('fails with line diagnostics when underlying native prose is modified', () => {
    const baseMarkdown = 'ポッケ農場では採掘ができる。\n役立つに違いない。'
    const alteredMarkdown =
      'ポッケ[[nojo]]では採掘《さいくつ》ができます。\n役立つ[[nichigainai]]。'

    const mismatch = checkImmutability({
      currentMarkdown: alteredMarkdown,
      baseMarkdown,
      currentDictionary: SAMPLE_DICTIONARY,
      baseDictionary: null,
      fileLabel: 'chapters/01.md',
    })

    assert.notEqual(mismatch, null)
    assert.match(mismatch, /chapters\/01\.md:1: stripped prose differs from base revision/)
  })
})
