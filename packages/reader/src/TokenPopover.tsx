import * as Dialog from '@radix-ui/react-dialog'
import * as Popover from '@radix-ui/react-popover'
import * as React from 'react'
import type { TokenNode } from './schema'

const DESKTOP_MEDIA_QUERY = '(min-width: 640px)'
const TOKEN_TRIGGER_SELECTOR = '[data-reader-token="true"]'

function useIsDesktop(): boolean {
  const [isDesktop, setIsDesktop] = React.useState(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return true
    }
    return window.matchMedia(DESKTOP_MEDIA_QUERY).matches
  })

  React.useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return
    }
    const media = window.matchMedia(DESKTOP_MEDIA_QUERY)
    const update = () => setIsDesktop(media.matches)
    update()
    media.addEventListener('change', update)
    return () => media.removeEventListener('change', update)
  }, [])

  return isDesktop
}

export interface ActiveTokenPopover {
  tokenKey: string
  node: TokenNode
  triggerEl: HTMLElement
  render: (node: TokenNode, close: () => void) => React.ReactNode
}

export interface TokenPopoverActions {
  openTokenPopover: (
    tokenKey: string,
    node: TokenNode,
    triggerEl: HTMLElement,
    render: (node: TokenNode, close: () => void) => React.ReactNode,
  ) => void
  closeTokenPopover: (expectedKey?: string) => void
}

const TokenPopoverActionsContext = React.createContext<TokenPopoverActions | null>(null)
const TokenPopoverKeyContext = React.createContext<string | null>(null)

function isTokenTriggerTarget(target: EventTarget | null): boolean {
  return target instanceof Element && Boolean(target.closest(TOKEN_TRIGGER_SELECTOR))
}

export function TokenPopoverProvider({ children }: { children: React.ReactNode }) {
  const [active, setActive] = React.useState<ActiveTokenPopover | null>(null)
  const activeRef = React.useRef<ActiveTokenPopover | null>(null)
  const restoreTriggerRef = React.useRef<HTMLElement | null>(null)
  const restoreOnEscapeRef = React.useRef(false)
  const isDesktop = useIsDesktop()

  React.useEffect(() => {
    activeRef.current = active
  }, [active])

  const closeTokenPopover = React.useCallback((expectedKey?: string) => {
    const current = activeRef.current
    if (!current || (expectedKey !== undefined && current.tokenKey !== expectedKey)) {
      return
    }
    restoreTriggerRef.current = restoreOnEscapeRef.current ? current.triggerEl : null
    restoreOnEscapeRef.current = false
    setActive(null)
  }, [])

  const openTokenPopover = React.useCallback(
    (
      tokenKey: string,
      node: TokenNode,
      triggerEl: HTMLElement,
      render: (node: TokenNode, close: () => void) => React.ReactNode,
    ) => {
      restoreTriggerRef.current = null
      restoreOnEscapeRef.current = false
      setActive({ tokenKey, node, triggerEl, render })
    },
    [],
  )

  const virtualAnchor = React.useMemo(
    () => ({ current: active?.triggerEl ?? (null as unknown as HTMLElement) }),
    [active?.triggerEl],
  )

  const handleCloseAutoFocus = React.useCallback((event: Event) => {
    const trigger = restoreTriggerRef.current
    restoreTriggerRef.current = null
    if (trigger?.isConnected) {
      event.preventDefault()
      trigger.focus()
    }
  }, [])

  const actions = React.useMemo<TokenPopoverActions>(
    () => ({
      openTokenPopover,
      closeTokenPopover,
    }),
    [openTokenPopover, closeTokenPopover],
  )

  return (
    <TokenPopoverActionsContext.Provider value={actions}>
      <TokenPopoverKeyContext.Provider value={active?.tokenKey ?? null}>
        {children}
        {active &&
          (isDesktop ? (
            <Popover.Root
              key={active.tokenKey}
              open
              onOpenChange={(open) => {
                if (!open) {
                  closeTokenPopover()
                }
              }}
            >
              <Popover.Anchor virtualRef={virtualAnchor} />
              <Popover.Portal>
                <Popover.Content
                  sideOffset={8}
                  collisionPadding={16}
                  onEscapeKeyDown={() => {
                    restoreOnEscapeRef.current = true
                  }}
                  onInteractOutside={(event) => {
                    if (isTokenTriggerTarget(event.target)) {
                      event.preventDefault()
                    }
                  }}
                  onCloseAutoFocus={handleCloseAutoFocus}
                  className="z-50 w-80 max-w-[calc(100vw-2rem)] rounded-xl border border-stone-200 bg-white p-4 text-stone-900 shadow-xl outline-none dark:border-stone-800 dark:bg-stone-900 dark:text-stone-100"
                >
                  {active.render(active.node, () => closeTokenPopover())}
                  <Popover.Arrow className="fill-white stroke-stone-200 dark:fill-stone-900 dark:stroke-stone-800" />
                </Popover.Content>
              </Popover.Portal>
            </Popover.Root>
          ) : (
            <Dialog.Root
              key={active.tokenKey}
              modal={false}
              open
              onOpenChange={(open) => {
                if (!open) {
                  closeTokenPopover()
                }
              }}
            >
              <Dialog.Portal>
                <Dialog.Content
                  aria-describedby={undefined}
                  onEscapeKeyDown={() => {
                    restoreOnEscapeRef.current = true
                  }}
                  onInteractOutside={(event) => {
                    if (isTokenTriggerTarget(event.target)) {
                      event.preventDefault()
                    }
                  }}
                  onCloseAutoFocus={handleCloseAutoFocus}
                  className="fixed inset-x-0 bottom-0 z-50 max-h-[82vh] overflow-y-auto rounded-t-2xl border-t border-stone-200/80 bg-white px-5 pt-3 pb-7 text-stone-900 shadow-[0_-12px_36px_-4px_rgba(0,0,0,0.14)] outline-none dark:border-stone-800 dark:bg-stone-900 dark:text-stone-100 dark:shadow-[0_-12px_36px_-4px_rgba(0,0,0,0.55)]"
                >
                  <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-stone-300 dark:bg-stone-700" />
                  <Dialog.Title className="sr-only">{active.node.id}</Dialog.Title>
                  {active.render(active.node, () => closeTokenPopover())}
                </Dialog.Content>
              </Dialog.Portal>
            </Dialog.Root>
          ))}
      </TokenPopoverKeyContext.Provider>
    </TokenPopoverActionsContext.Provider>
  )
}

export function useTokenPopoverActions(): TokenPopoverActions | null {
  return React.useContext(TokenPopoverActionsContext)
}

export function useActiveTokenKey(): string | null {
  return React.useContext(TokenPopoverKeyContext)
}
