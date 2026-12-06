import * as React from 'react'
import type {
  BlockNode,
  InlineNode,
  ListNode,
  ReaderActions,
  ReaderFontSize,
  RubyNode,
  TableAlignment,
  TokenNode,
} from './schema'
import { useReader } from './state'
import { useActiveTokenKey, useTokenPopoverActions } from './TokenPopover'

export const READER_FONT_SIZE_CLASSES: Record<ReaderFontSize, string> = {
  sm: 'text-[15px] leading-[2]',
  md: 'text-[17px] leading-[2.1]',
  lg: 'text-[19px] leading-[2.15]',
}

const ALIGNMENT_CLASSES: Record<TableAlignment, string> = {
  left: 'text-left',
  center: 'text-center',
  right: 'text-right',
}

export function RubyText({
  node,
  disableFocus = false,
}: {
  node: RubyNode
  disableFocus?: boolean
}) {
  const {
    preferences: { furiganaMode },
  } = useReader()

  if (furiganaMode === 'off') {
    return <span>{node.base}</span>
  }

  if (furiganaMode === 'peek') {
    return (
      <ruby
        tabIndex={disableFocus ? undefined : 0}
        className="group/ruby mx-0.5 cursor-pointer align-baseline rounded-sm transition-colors hover:bg-amber-100/70 focus:bg-amber-100/70 focus:outline-none dark:hover:bg-amber-900/35 dark:focus:bg-amber-900/35"
      >
        {node.base}
        <rp>(</rp>
        <rt className="text-[0.62em] font-normal text-stone-500 opacity-0 transition-opacity duration-150 select-none group-hover/ruby:opacity-100 group-focus/ruby:opacity-100 dark:text-stone-400">
          {node.reading}
        </rt>
        <rp>)</rp>
      </ruby>
    )
  }

  return (
    <ruby className="mx-0.5 align-baseline">
      {node.base}
      <rp>(</rp>
      <rt className="text-[0.62em] font-normal text-stone-500 dark:text-stone-400 select-none">
        {node.reading}
      </rt>
      <rp>)</rp>
    </ruby>
  )
}

function BlurRecallButton({
  children,
  className = '',
}: {
  children: React.ReactNode
  className?: string
}) {
  const [revealed, setRevealed] = React.useState(false)

  return (
    <button
      type="button"
      aria-pressed={revealed}
      title={revealed ? 'クリックで隠す' : 'クリックまたはホバーで表示'}
      onClick={() => setRevealed((prev) => !prev)}
      className={`inline-block cursor-pointer border-0 bg-transparent p-0 text-left font-inherit text-inherit rounded-sm transition-[filter,opacity] duration-150 focus:outline-none focus:ring-1 focus:ring-amber-500/60 ${
        revealed
          ? 'blur-0'
          : 'blur-[5px] select-none hover:blur-0 focus:blur-0'
      } ${className}`}
    >
      {children}
    </button>
  )
}

export function RecallText({
  children,
  className = '',
}: {
  children: React.ReactNode
  className?: string
}) {
  const {
    preferences: { recallMode },
  } = useReader()

  if (recallMode === 'show') {
    return <span className={className}>{children}</span>
  }

  return <BlurRecallButton className={className}>{children}</BlurRecallButton>
}

function TokenChip({
  node,
  onTokenSelect,
  renderTokenPopover,
  resolveTokenDisplay,
  resolveTokenKind,
}: {
  node: TokenNode
} & ReaderActions) {
  const popoverActions = useTokenPopoverActions()
  const activeTokenKey = useActiveTokenKey()
  const tokenKey = React.useId()

  React.useEffect(() => {
    return () => {
      popoverActions?.closeTokenPopover(tokenKey)
    }
  }, [popoverActions, tokenKey])

  const tokenKind = resolveTokenKind?.(node) ?? 'vocab'
  const colorClass =
    tokenKind === 'grammar'
      ? 'text-violet-700 dark:text-violet-300 decoration-violet-300 dark:decoration-violet-700'
      : 'text-sky-700 dark:text-sky-300 decoration-sky-300 dark:decoration-sky-700'

  const isInteractive = Boolean(onTokenSelect || renderTokenPopover)
  const displayNodes = resolveTokenDisplay?.(node) ?? node.children
  const content = <InlineRenderer nodes={displayNodes} disableRubyFocus={isInteractive} />

  if (!isInteractive) {
    return (
      <span className={`inline underline decoration-dotted underline-offset-4 px-0.5 font-medium ${colorClass}`}>
        {content}
      </span>
    )
  }

  const isActive = activeTokenKey === tokenKey
  const activeClass = isActive
    ? tokenKind === 'grammar'
      ? 'decoration-solid bg-violet-50/70 dark:bg-violet-950/30'
      : 'decoration-solid bg-sky-50/70 dark:bg-sky-950/30'
    : 'decoration-dotted'

  return (
    <button
      type="button"
      data-reader-token="true"
      aria-expanded={renderTokenPopover ? isActive : undefined}
      onClick={(event) => {
        if (renderTokenPopover && popoverActions) {
          if (isActive) {
            popoverActions.closeTokenPopover(tokenKey)
          } else {
            popoverActions.openTokenPopover(tokenKey, node, event.currentTarget, renderTokenPopover)
            onTokenSelect?.(node)
          }
          return
        }
        onTokenSelect?.(node)
      }}
      className={`inline cursor-pointer rounded-xs underline underline-offset-4 px-0.5 font-medium transition-colors hover:bg-stone-100/70 focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-500 dark:hover:bg-stone-800/60 ${activeClass} ${colorClass}`}
    >
      {content}
    </button>
  )
}

export interface InlineRendererProps extends ReaderActions {
  nodes: readonly InlineNode[]
  disableRubyFocus?: boolean
}

export function InlineRenderer({
  nodes,
  onTokenSelect,
  renderTokenPopover,
  resolveTokenDisplay,
  resolveTokenKind,
  disableRubyFocus = false,
}: InlineRendererProps) {
  const actionProps: ReaderActions = {
    ...(onTokenSelect ? { onTokenSelect } : {}),
    ...(renderTokenPopover ? { renderTokenPopover } : {}),
    ...(resolveTokenDisplay ? { resolveTokenDisplay } : {}),
    ...(resolveTokenKind ? { resolveTokenKind } : {}),
  }

  return (
    <>
      {nodes.map((node, index) => {
        switch (node.type) {
          case 'text':
            return <React.Fragment key={index}>{node.content}</React.Fragment>
          case 'break':
            return <br key={index} />
          case 'ruby':
            return <RubyText key={index} node={node} disableFocus={disableRubyFocus} />
          case 'token':
            return (
              <TokenChip
                key={`${node.id}-${index}`}
                node={node}
                {...actionProps}
              />
            )
          case 'emphasis': {
            if (node.style === 'code') {
              return (
                <code
                  key={index}
                  className="rounded bg-stone-100 px-1.5 py-0.5 font-mono text-[0.88em] text-stone-800 dark:bg-stone-800 dark:text-stone-200"
                >
                  <InlineRenderer
                    nodes={node.children}
                    disableRubyFocus={disableRubyFocus}
                    {...actionProps}
                  />
                </code>
              )
            }
            if (node.style === 'strong') {
              return (
                <strong key={index} className="font-semibold text-stone-950 dark:text-stone-50">
                  <InlineRenderer
                    nodes={node.children}
                    disableRubyFocus={disableRubyFocus}
                    {...actionProps}
                  />
                </strong>
              )
            }
            return (
              <em key={index} className="italic">
                <InlineRenderer
                  nodes={node.children}
                  disableRubyFocus={disableRubyFocus}
                  {...actionProps}
                />
              </em>
            )
          }
          default: {
            const exhaustive: never = node
            return exhaustive
          }
        }
      })}
    </>
  )
}

function ListRenderer({
  list,
  onTokenSelect,
  renderTokenPopover,
  resolveTokenDisplay,
  resolveTokenKind,
}: {
  list: ListNode
} & ReaderActions) {
  const Tag = list.ordered ? 'ol' : 'ul'
  const listStyle = list.ordered ? 'list-decimal' : 'list-disc'
  const actionProps: ReaderActions = {
    ...(onTokenSelect ? { onTokenSelect } : {}),
    ...(renderTokenPopover ? { renderTokenPopover } : {}),
    ...(resolveTokenDisplay ? { resolveTokenDisplay } : {}),
    ...(resolveTokenKind ? { resolveTokenKind } : {}),
  }
  return (
    <Tag className={`space-y-1.5 pl-6 ${listStyle}`}>
      {list.items.map((item, itemIndex) => (
        <li key={itemIndex}>
          <InlineRenderer nodes={item.content} {...actionProps} />
          {item.children && (
            <div className="mt-1.5">
              <ListRenderer list={item.children} {...actionProps} />
            </div>
          )}
        </li>
      ))}
    </Tag>
  )
}

function renderHeading(
  block: Extract<BlockNode, { type: 'heading' }>,
  actionProps: ReaderActions,
) {
  const inline = <InlineRenderer nodes={block.children} {...actionProps} />
  switch (block.level) {
    case 1:
      return (
        <h1 id={block.id} className="scroll-mt-28 text-2xl font-bold tracking-tight text-stone-950 dark:text-stone-50">
          {inline}
        </h1>
      )
    case 2:
      return (
        <h2 id={block.id} className="mt-10 scroll-mt-28 border-b border-stone-200 pb-2 text-xl font-bold text-stone-900 dark:border-stone-800 dark:text-stone-100">
          {inline}
        </h2>
      )
    case 3:
      return (
        <h3 id={block.id} className="mt-7 scroll-mt-28 text-lg font-semibold text-stone-900 dark:text-stone-100">
          {inline}
        </h3>
      )
    case 4:
      return (
        <h4 id={block.id} className="mt-5 scroll-mt-28 text-base font-semibold text-stone-800 dark:text-stone-200">
          {inline}
        </h4>
      )
    case 5:
      return (
        <h5 id={block.id} className="mt-4 scroll-mt-28 text-sm font-semibold text-stone-800 dark:text-stone-200">
          {inline}
        </h5>
      )
    case 6:
      return (
        <h6 id={block.id} className="mt-4 scroll-mt-28 text-sm font-medium text-stone-700 dark:text-stone-300">
          {inline}
        </h6>
      )
  }
}

export interface DocumentRendererProps extends ReaderActions {
  blocks: readonly BlockNode[]
  className?: string
}

export function DocumentRenderer({
  blocks,
  className = '',
  onTokenSelect,
  renderTokenPopover,
  resolveTokenDisplay,
  resolveTokenKind,
}: DocumentRendererProps) {
  const {
    preferences: { fontSize },
  } = useReader()
  const actionProps: ReaderActions = {
    ...(onTokenSelect ? { onTokenSelect } : {}),
    ...(renderTokenPopover ? { renderTokenPopover } : {}),
    ...(resolveTokenDisplay ? { resolveTokenDisplay } : {}),
    ...(resolveTokenKind ? { resolveTokenKind } : {}),
  }

  return (
    <article className={`space-y-4 text-stone-800 dark:text-stone-200 ${READER_FONT_SIZE_CLASSES[fontSize]} ${className}`}>
      {blocks.map((block, index) => {
        switch (block.type) {
          case 'heading':
            return <React.Fragment key={block.id}>{renderHeading(block, actionProps)}</React.Fragment>
          case 'paragraph':
            return (
              <p key={index}>
                <InlineRenderer nodes={block.children} {...actionProps} />
              </p>
            )
          case 'blockquote':
            return (
              <blockquote
                key={index}
                className="rounded-r-lg border-l-3 border-amber-500/70 bg-amber-50/50 py-2.5 pr-4 pl-4 text-stone-700 dark:border-amber-500/50 dark:bg-amber-950/20 dark:text-stone-300"
              >
                <InlineRenderer nodes={block.children} {...actionProps} />
              </blockquote>
            )
          case 'list':
            return (
              <ListRenderer
                key={index}
                list={block}
                {...actionProps}
              />
            )
          case 'code':
            return (
              <div key={index} className="overflow-hidden rounded-xl border border-stone-200 bg-stone-50 dark:border-stone-800 dark:bg-stone-900/90">
                {block.language && (
                  <div className="border-b border-stone-200 bg-stone-100/80 px-3.5 py-1.5 text-[11px] font-medium tracking-wide text-stone-500 uppercase dark:border-stone-800 dark:bg-stone-900 dark:text-stone-400">
                    {block.language === 'mermaid' ? '相関図・フロー図' : block.language}
                  </div>
                )}
                <pre className="overflow-x-auto p-4 font-mono text-xs leading-relaxed text-stone-800 dark:text-stone-200">
                  <code>{block.content}</code>
                </pre>
              </div>
            )
          case 'table':
            return (
              <div key={index} className="overflow-x-auto rounded-lg border border-stone-200 dark:border-stone-800">
                <table className="w-full border-collapse text-sm">
                  <thead className="bg-stone-100 text-stone-900 dark:bg-stone-900 dark:text-stone-100">
                    <tr>
                      {block.headers.map((header, headerIndex) => {
                        const align = block.alignments[headerIndex] ?? 'left'
                        return (
                          <th
                            key={headerIndex}
                            scope="col"
                            className={`border-b border-stone-200 px-3 py-2 font-semibold dark:border-stone-800 ${ALIGNMENT_CLASSES[align]}`}
                          >
                            <InlineRenderer nodes={header} {...actionProps} />
                          </th>
                        )
                      })}
                    </tr>
                  </thead>
                  <tbody>
                    {block.rows.map((row, rowIndex) => (
                      <tr key={rowIndex} className="border-b border-stone-100 last:border-b-0 dark:border-stone-800/70">
                        {row.map((cell, cellIndex) => {
                          const align = block.alignments[cellIndex] ?? 'left'
                          return (
                            <td key={cellIndex} className={`px-3 py-2 align-top ${ALIGNMENT_CLASSES[align]}`}>
                              <InlineRenderer nodes={cell} {...actionProps} />
                            </td>
                          )
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )
          case 'divider':
            return <hr key={index} className="my-6 border-stone-200 dark:border-stone-800" />
          default: {
            const exhaustive: never = block
            return exhaustive
          }
        }
      })}
    </article>
  )
}
