import { WORK_CATEGORIES, WORK_CATEGORY_LABELS, WORKS } from './catalog'

export interface LibraryShelfViewProps {
  readonly onSelectWork: (workId: string) => void
}

export function LibraryShelfView({ onSelectWork }: LibraryShelfViewProps) {
  return (
    <main className="mx-auto max-w-4xl space-y-10 px-4 py-10 sm:py-12">
      <header className="space-y-1.5">
        <h1 className="text-2xl font-bold tracking-tight text-stone-950 dark:text-stone-50">
          書棚
        </h1>
        <p className="text-sm text-stone-600 dark:text-stone-400">
          読書・ゲーム・文法の日本語学習ライブラリ
        </p>
      </header>

      <div className="space-y-9">
        {WORK_CATEGORIES.map((category) => {
          const items = WORKS.filter((work) => work.category === category)
          if (items.length === 0) {
            return null
          }

          return (
            <section key={category} aria-labelledby={`shelf-heading-${category}`} className="space-y-3">
              <h2
                id={`shelf-heading-${category}`}
                className="border-b border-stone-200 pb-2 text-xs font-semibold tracking-wider text-stone-500 dark:border-stone-800 dark:text-stone-400"
              >
                {WORK_CATEGORY_LABELS[category]}
              </h2>

              <div className="grid gap-3 sm:grid-cols-2">
                {items.map((work) => (
                  <a
                    key={work.id}
                    href={`?work=${encodeURIComponent(work.id)}`}
                    onClick={(event) => {
                      if (
                        !event.metaKey &&
                        !event.ctrlKey &&
                        !event.shiftKey &&
                        !event.altKey &&
                        event.button === 0
                      ) {
                        event.preventDefault()
                        onSelectWork(work.id)
                      }
                    }}
                    className="group flex flex-col justify-between rounded-xl border border-stone-200/90 bg-white p-5 transition-colors hover:border-amber-400/80 dark:border-stone-800 dark:bg-stone-900 dark:hover:border-amber-500/60"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-semibold text-amber-900 dark:bg-amber-950 dark:text-amber-300">
                          {work.level}
                        </span>
                        <span className="text-[11px] text-stone-500 dark:text-stone-400">
                          {work.meta}
                        </span>
                      </div>

                      <h3 className="mt-3 text-base font-bold text-stone-950 transition-colors group-hover:text-amber-900 dark:text-stone-50 dark:group-hover:text-amber-300">
                        {work.title}
                      </h3>
                      <p className="mt-1 text-sm leading-relaxed text-stone-600 dark:text-stone-400">
                        {work.subtitle}
                      </p>
                    </div>

                    <div className="mt-4 flex items-center justify-end text-xs font-medium text-stone-500 transition-colors group-hover:text-amber-800 dark:text-stone-400 dark:group-hover:text-amber-300">
                      <span>開く →</span>
                    </div>
                  </a>
                ))}
              </div>
            </section>
          )
        })}
      </div>
    </main>
  )
}
