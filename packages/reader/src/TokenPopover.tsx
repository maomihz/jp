import * as Dialog from '@radix-ui/react-dialog'
import * as Popover from '@radix-ui/react-popover'
import * as React from 'react'

const DESKTOP_MEDIA_QUERY = '(min-width: 640px)'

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

export interface TokenPopoverProps {
  trigger: React.ReactElement
  title: string
  children: (close: () => void) => React.ReactNode
  onOpen?: () => void
}

export function TokenPopover({ trigger, title, children, onOpen }: TokenPopoverProps) {
  const [open, setOpen] = React.useState(false)
  const isDesktop = useIsDesktop()

  const handleOpenChange = React.useCallback(
    (nextOpen: boolean) => {
      setOpen(nextOpen)
      if (nextOpen) {
        onOpen?.()
      }
    },
    [onOpen],
  )

  const close = React.useCallback(() => setOpen(false), [])

  if (isDesktop) {
    return (
      <Popover.Root open={open} onOpenChange={handleOpenChange}>
        <Popover.Trigger asChild>{trigger}</Popover.Trigger>
        <Popover.Portal>
          <Popover.Content
            sideOffset={8}
            collisionPadding={16}
            className="z-50 w-80 max-w-[calc(100vw-2rem)] rounded-xl border border-stone-200 bg-white p-4 text-stone-900 shadow-xl outline-none dark:border-stone-800 dark:bg-stone-900 dark:text-stone-100"
          >
            {children(close)}
            <Popover.Arrow className="fill-white stroke-stone-200 dark:fill-stone-900 dark:stroke-stone-800" />
          </Popover.Content>
        </Popover.Portal>
      </Popover.Root>
    )
  }

  return (
    <Dialog.Root open={open} onOpenChange={handleOpenChange}>
      <Dialog.Trigger asChild>{trigger}</Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-transparent" />
        <Dialog.Content
          aria-describedby={undefined}
          className="fixed inset-x-0 bottom-0 z-50 max-h-[82vh] overflow-y-auto rounded-t-2xl border-t border-stone-200/80 bg-white px-5 pt-3 pb-7 text-stone-900 shadow-[0_-12px_36px_-4px_rgba(0,0,0,0.14)] outline-none dark:border-stone-800 dark:bg-stone-900 dark:text-stone-100 dark:shadow-[0_-12px_36px_-4px_rgba(0,0,0,0.55)]"
        >
          <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-stone-300 dark:bg-stone-700" />
          <Dialog.Title className="sr-only">{title}</Dialog.Title>
          {children(close)}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
