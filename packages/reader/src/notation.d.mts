export interface StripAnnotationsOptions {
  readonly resolveTokenSurface?: (id: string) => string | undefined
}

export declare const PAIRED_READING_SOURCE: string
export declare const PIPE_RUBY_SOURCE: string
export declare const KANJI_RUBY_SOURCE: string
export declare const BRACE_PIPE_RUBY_SOURCE: string
export declare const TOKEN_SOURCE: string

export declare const RUBY_PATTERN: RegExp
export declare const RUBY_OR_TOKEN_PATTERN: RegExp
export declare const TOKEN_PATTERN: RegExp

export declare function stripRubyOnly(text: string): string
export declare function stripInlineAnnotations(
  line: string,
  options?: StripAnnotationsOptions,
): string
export declare function stripAnnotations(
  markdown: string,
  options?: StripAnnotationsOptions,
): string
