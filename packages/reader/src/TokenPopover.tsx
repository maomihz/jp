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
  instanceId: number
  node: TokenNode
  triggerEl: HTMLElement
  render: (node: TokenNode, close: () => void) => React.ReactNode
}

export interface TokenPopoverContextValue {
  activeTriggerEl: HTMLElement | null
  openTokenPopover: (
    node: TokenNode,
    triggerEl: HTMLElement,
    render: (node: TokenNode, close: () => void) => React.ReactNode,
  ) => boolean
  closeTokenPopover: () => void
}

const TokenPopoverContext = React.createContext<TokenPopoverContextValue | null>(null)

function isTokenTriggerTarget(target: EventTarget | null): boolean {
  return target instanceof Element && Boolean(target.closest(TOKEN_TRIGGER_SELECTOR))
}

export function TokenPopoverProvider({ children }: { children: React.ReactNode }) {
  const [active, setActive] = React.useState<ActiveTokenPopover | null>(null)
  const nextInstanceIdRef = React.useRef(1)
  const virtualAnchorRef = React.useRef<HTMLElement>(null!)
  const isDesktop = useIsDesktop()

  const closeTokenPopover = React.useCallback(() => {
    setActive(null)
  }, [])

  const openTokenPopover = React.useCallback(
    (
      node: TokenNode,
      triggerEl: HTMLElement,
      render: (node: TokenNode, close: () => void) => React.ReactNode,
    ): boolean => {
      let opened = false
      setActive((prev) => {
        if (prev?.triggerEl === triggerEl) {
          return null
        }
        opened = true
        const instanceId = nextInstanceIdRef.current++
        return { instanceId, node, triggerEl, render }
      })
      return opened
    },
    [],
  )

  virtualAnchorRef.current = active?.triggerEl ?? (null as unknown as HTMLElement)

  const contextValue = React.useMemo<TokenPopoverContextValue>(
    () => ({
      activeTriggerEl: active?.triggerEl ?? null,
      openTokenPopover,
      closeTokenPopover,
    }),
    [active?.triggerEl, openTokenPopover, closeTokenPopover],
  )

  return (
    <TokenPopoverContext.Provider value={contextValue}>
      {children}
      {active &&
        (isDesktop ? (
          <Popover.Root
            key={active.instanceId}
            open
            onOpenChange={(open) => {
              if (!open) {
                closeTokenPopover()
              }
            }}
          >
            <Popover.Anchor virtualRef={virtualAnchorRef} />
            <Popover.Portal>
              <Popover.Content
                sideOffset={8}
                collisionPadding={16}
                onPointerDownOutside={(event) => {
                  if (isTokenTriggerTarget(event.target)) {
                    event.preventDefault()
                  }
                }}
                className="z-50 w-80 max-w-[calc(100vw-2rem)] rounded-xl border border-stone-200 bg-white p-4 text-stone-900 shadow-xl outline-none dark:border-stone-800 dark:bg-stone-900 dark:text-stone-100"
              >
                {active.render(active.node, closeTokenPopover)}
                <Popover.Arrow className="fill-white stroke-stone-200 dark:fill-stone-900 dark:stroke-stone-800" />
              </Popover.Content>
            </Popover.Portal>
          </Popover.Root>
        ) : (
          <Dialog.Root
            key={active.instanceId}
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
                onPointerDownOutside={(event) => {
                  if (isTokenTriggerTarget(event.target)) {
                    event.preventDefault()
                  }
                }}
                className="fixed inset-x-0 bottom-0 z-50 max-h-[82vh] overflow-y-auto rounded-t-2xl border-t border-stone-200/80 bg-white px-5 pt-3 pb-7 text-stone-900 shadow-[0_-12px_36px_-4px_rgba(0,0,0,0.14)] outline-none dark:border-stone-800 dark:bg-stone-900 dark:text-stone-100 dark:shadow-[0_-12px_36px_-4px_rgba(0,0,0,0.55)]"
              >
                <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-stone-300 dark:bg-stone-700" />
                <Dialog.Title className="sr-only">{active.node.id}</Dialog.Title>
                {active.render(active.node, closeTokenPopover)}
              </Dialog.Content>
            </Dialog.Portal>
          </Dialog.Root>
        ))}
    </TokenPopoverContext.Provider>
  )
}

export function useTokenPopover(): TokenPopoverContextValue | null {
  return React.useContext(TokenPopoverContext)
}
