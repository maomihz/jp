import * as React from 'react'

export interface SidebarLayoutProps {
  sidebarHeader?: React.ReactNode
  sidebarNav?: React.ReactNode
  sidebarFooter?: React.ReactNode
  mobileNavLabel?: string
  children: React.ReactNode
}

export function SidebarLayout({
  sidebarHeader,
  sidebarNav,
  sidebarFooter,
  mobileNavLabel = '目次・移動',
  children,
}: SidebarLayoutProps) {
  const [mobileNavOpen, setMobileNavOpen] = React.useState(false)
  const navContainerId = React.useId()
  const navContainerRef = React.useRef<HTMLDivElement | null>(null)
  const hasCollapsibleContent = Boolean(sidebarNav || sidebarFooter)

  React.useEffect(() => {
    if (!mobileNavOpen) {
      return
    }
    const container = navContainerRef.current
    if (!container) {
      return
    }
    const handleNavActivate = (event: MouseEvent) => {
      if (event.target instanceof Element && event.target.closest('a, button')) {
        setMobileNavOpen(false)
      }
    }
    container.addEventListener('click', handleNavActivate)
    return () => container.removeEventListener('click', handleNavActivate)
  }, [mobileNavOpen])

  return (
    <div className="mx-auto grid max-w-6xl grid-cols-1 gap-6 px-4 py-6 lg:grid-cols-[270px_minmax(0,1fr)] lg:gap-8 lg:py-8">
      <aside className="space-y-4 lg:sticky lg:top-20 lg:max-h-[calc(100vh-6rem)] lg:overflow-y-auto lg:pr-2">
        {sidebarHeader}

        {hasCollapsibleContent && (
          <div className="space-y-2">
            <button
              type="button"
              onClick={() => setMobileNavOpen((prev) => !prev)}
              aria-expanded={mobileNavOpen}
              aria-controls={navContainerId}
              className="flex w-full items-center justify-between rounded-lg border border-stone-200 bg-white px-3 py-2 text-xs font-medium text-stone-700 transition-colors hover:bg-stone-50 lg:hidden dark:border-stone-800 dark:bg-stone-900 dark:text-stone-300 dark:hover:bg-stone-800"
            >
              <span>{mobileNavLabel}</span>
              <span aria-hidden="true">{mobileNavOpen ? '▲' : '▼'}</span>
            </button>
            <div
              id={navContainerId}
              ref={navContainerRef}
              className={mobileNavOpen ? 'space-y-4' : 'hidden space-y-4 lg:block'}
            >
              {sidebarNav}
              {sidebarFooter}
            </div>
          </div>
        )}
      </aside>

      <div className="min-w-0">{children}</div>
    </div>
  )
}
