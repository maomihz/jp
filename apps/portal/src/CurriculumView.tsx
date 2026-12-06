import * as React from 'react'
import { READER_FONT_SIZE_CLASSES, RecallText, useReader } from '@jp/reader'
import { InlineText } from './components/InlineText'
import { PrevNextNav } from './components/PrevNextNav'
import { SearchInput } from './components/SearchInput'
import { SegmentedControl } from './components/SegmentedControl'
import type { SegmentedOption } from './components/SegmentedControl'
import { SidebarLayout } from './components/SidebarLayout'
import { CURRICULUM_UNITS, SYNONYM_MATRICES } from './curriculum'
import type { CurriculumLesson, QuizQuestion, SynonymMatrix } from './curriculum'

const QUESTION_TYPE_LABELS: Readonly<Record<string, string>> = {
  fill_blank: '空欄補充',
  attachment_trap: '接続の注意点',
  nuance_choice: 'ニュアンス選択',
  star_order: '語順整序',
  context_match: '文脈判断',
}

function formatQuestionType(type: string): string {
  return QUESTION_TYPE_LABELS[type] ?? '確認問題'
}

function LessonQuiz({
  questions,
}: {
  questions: readonly QuizQuestion[]
}) {
  const [selected, setSelected] = React.useState<Record<string, number>>({})

  if (questions.length === 0) {
    return null
  }

  const answeredCount = questions.filter((q) => selected[q.question_id] !== undefined).length
  const correctCount = questions.filter(
    (q) => selected[q.question_id] === q.correct_index,
  ).length

  return (
    <section className="mt-8 space-y-4 border-t border-stone-200 pt-6 dark:border-stone-800">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-semibold text-stone-900 dark:text-stone-100">確認クイズ</h2>
        {answeredCount > 0 && (
          <div className="flex items-center gap-3 text-xs">
            <span className="font-medium text-stone-600 dark:text-stone-400">
              {correctCount} / {answeredCount} 正解
            </span>
            <button
              type="button"
              onClick={() => setSelected({})}
              className="rounded border border-stone-200 px-2 py-0.5 text-stone-600 transition-colors hover:bg-stone-100 dark:border-stone-700 dark:text-stone-300 dark:hover:bg-stone-800"
            >
              やり直す
            </button>
          </div>
        )}
      </div>

      {questions.map((question, qIndex) => {
        const picked = selected[question.question_id]
        const answered = picked !== undefined
        const isCorrect = picked === question.correct_index

        return (
          <div
            key={question.question_id}
            className="rounded-xl border border-stone-200 bg-white p-4 dark:border-stone-800 dark:bg-stone-900"
          >
            <div className="mb-1 flex items-center justify-between text-xs text-stone-500 dark:text-stone-400">
              <span>
                問{qIndex + 1}・{formatQuestionType(question.question_type)}
              </span>
              {answered && (
                <span
                  className={
                    isCorrect
                      ? 'font-semibold text-emerald-600 dark:text-emerald-400'
                      : 'font-semibold text-rose-600 dark:text-rose-400'
                  }
                >
                  {isCorrect ? '正解' : '不正解'}
                </span>
              )}
            </div>
            <p className="font-medium text-stone-950 dark:text-stone-50">
              <InlineText text={question.prompt_ja_ruby} />
            </p>
            <p className="mt-1 text-[0.8em] text-stone-500 dark:text-stone-400">
              <RecallText>{question.context_en}</RecallText>
            </p>

            <div className="mt-3 grid gap-2 sm:grid-cols-2">
              {question.choices.map((choice, cIndex) => {
                const isPicked = picked === cIndex
                const isRightChoice = cIndex === question.correct_index
                let buttonClass =
                  'border-stone-200 bg-stone-50 text-stone-800 hover:bg-stone-100 dark:border-stone-700 dark:bg-stone-800/60 dark:text-stone-200 dark:hover:bg-stone-800'
                if (answered && isRightChoice) {
                  buttonClass =
                    'border-emerald-500 bg-emerald-50 text-emerald-900 dark:border-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-200'
                } else if (answered && isPicked && !isCorrect) {
                  buttonClass =
                    'border-rose-500 bg-rose-50 text-rose-900 dark:border-rose-600 dark:bg-rose-950/60 dark:text-rose-200'
                }

                return (
                  <button
                    key={`${question.question_id}-${choice}`}
                    type="button"
                    onClick={() =>
                      setSelected((prev) => ({ ...prev, [question.question_id]: cIndex }))
                    }
                    className={`rounded-md border px-3 py-2 text-left text-[0.9em] transition-colors ${buttonClass}`}
                  >
                    <InlineText text={choice} disableRubyFocus />
                  </button>
                )
              })}
            </div>

            {answered && (
              <p className="mt-3 rounded-md bg-stone-50 p-3 text-[0.82em] leading-relaxed text-stone-700 dark:bg-stone-950 dark:text-stone-300">
                <InlineText text={question.explanation} />
              </p>
            )}
          </div>
        )
      })}
    </section>
  )
}

function LessonView({
  lesson,
  prevLabel,
  nextLabel,
  onPrev,
  onNext,
}: {
  lesson: CurriculumLesson
  prevLabel?: string
  nextLabel?: string
  onPrev?: () => void
  onNext?: () => void
}) {
  return (
    <div className="space-y-6">
      <div className="border-b border-stone-200 pb-4 dark:border-stone-800">
        <span className="text-xs font-semibold tracking-wider text-stone-500 dark:text-stone-400">
          第{lesson.lesson_number}課・{lesson.lesson_id}
        </span>
        <h1 className="mt-1 text-2xl font-bold text-stone-950 dark:text-stone-50">
          {lesson.renshuu_title}
        </h1>
        <p className="mt-2 text-stone-700 dark:text-stone-300">
          <InlineText text={lesson.summary} />
        </p>
        {lesson.study_tip && (
          <blockquote className="mt-3 rounded-r-lg border-l-3 border-amber-500/70 bg-amber-50/50 py-2 pr-3 pl-3.5 text-[0.9em] text-stone-700 dark:border-amber-500/50 dark:bg-amber-950/20 dark:text-stone-300">
            <InlineText text={lesson.study_tip} />
          </blockquote>
        )}
      </div>

      <div className="space-y-6">
        {lesson.grammar_points.map((gp) => (
          <section
            key={gp.id}
            className="rounded-xl border border-stone-200 bg-white p-5 dark:border-stone-800 dark:bg-stone-900"
          >
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="text-xl font-bold text-stone-950 dark:text-stone-50">
                <InlineText text={gp.pattern_ruby} />
              </h2>
              <span className="rounded-full bg-stone-100 px-2.5 py-0.5 text-xs font-medium text-stone-600 dark:bg-stone-800 dark:text-stone-300">
                {gp.register}
              </span>
            </div>
            <p className="mt-1 text-[0.92em] font-medium text-stone-700 dark:text-stone-300">
              <RecallText>{gp.meaning_en}</RecallText>
            </p>
            <p className="mt-3 text-[0.9em] leading-relaxed text-stone-700 dark:text-stone-300">
              <InlineText text={gp.mental_model} />
            </p>

            {gp.formation.length > 0 && (
              <div className="mt-4 overflow-x-auto rounded-lg border border-stone-200 dark:border-stone-800">
                <table className="w-full border-collapse text-left text-[0.82em]">
                  <thead className="bg-stone-100 text-stone-900 dark:bg-stone-800 dark:text-stone-100">
                    <tr>
                      <th scope="col" className="px-3 py-2 font-semibold">
                        接続
                      </th>
                      <th scope="col" className="px-3 py-2 font-semibold">
                        形
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {gp.formation.map((rule) => (
                      <tr
                        key={`${rule.pos}-${rule.rule}`}
                        className="border-t border-stone-100 dark:border-stone-800"
                      >
                        <td className="px-3 py-2 font-medium text-stone-700 dark:text-stone-300">
                          {rule.pos}
                        </td>
                        <td className="px-3 py-2">
                          <InlineText text={rule.rule} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {gp.examples.length > 0 && (
              <ul className="mt-4 space-y-2.5">
                {gp.examples.map((ex) => (
                  <li key={ex.ja_ruby} className="rounded-lg bg-stone-50 p-3 dark:bg-stone-950">
                    <p className="font-medium text-stone-950 dark:text-stone-50">
                      <InlineText text={ex.ja_ruby} />
                    </p>
                    <p className="mt-0.5 text-[0.82em] text-stone-600 dark:text-stone-400">
                      <RecallText>{ex.en}</RecallText>
                    </p>
                  </li>
                ))}
              </ul>
            )}

            {gp.pitfalls.length > 0 && (
              <ul className="mt-4 list-disc space-y-1 pl-5 text-[0.82em] text-stone-600 dark:text-stone-400">
                {gp.pitfalls.map((pitfall) => (
                  <li key={pitfall}>
                    <InlineText text={pitfall} />
                  </li>
                ))}
              </ul>
            )}
          </section>
        ))}
      </div>

      <LessonQuiz key={lesson.lesson_id} questions={lesson.practice_quiz ?? []} />

      <PrevNextNav
        {...(onPrev ? { prev: { label: prevLabel ?? '前のレッスン', onClick: onPrev } } : {})}
        {...(onNext ? { next: { label: nextLabel ?? '次のレッスン', onClick: onNext } } : {})}
      />
    </div>
  )
}

function MatrixView({ matrix }: { matrix: SynonymMatrix }) {
  return (
    <div className="space-y-6">
      <div className="border-b border-stone-200 pb-4 dark:border-stone-800">
        <span className="text-xs font-semibold tracking-wider text-stone-500 dark:text-stone-400">
          {matrix.matrix_id}・{matrix.theme}
        </span>
        <h1 className="mt-1 text-2xl font-bold text-stone-950 dark:text-stone-50">
          {matrix.title}
        </h1>
        <p className="mt-2 text-[0.9em] leading-relaxed text-stone-700 dark:text-stone-300">
          <InlineText text={matrix.decision_heuristic} />
        </p>
      </div>

      <div className="overflow-x-auto rounded-xl border border-stone-200 dark:border-stone-800">
        <table className="w-full border-collapse text-left text-[0.88em]">
          <thead className="bg-stone-100 text-stone-900 dark:bg-stone-900 dark:text-stone-100">
            <tr>
              {matrix.columns.map((col) => (
                <th
                  key={col}
                  scope="col"
                  className="border-b border-stone-200 px-3 py-2 font-semibold dark:border-stone-800"
                >
                  {col}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {matrix.rows.map((row) => {
              const rowKey = row.join('|')
              return (
                <tr
                  key={rowKey}
                  className="border-b border-stone-100 last:border-b-0 dark:border-stone-800/70"
                >
                  {row.map((cell, cIdx) => (
                    <td
                      key={`${rowKey}-${matrix.columns[cIdx] ?? cell}`}
                      className="px-3 py-2 align-top"
                    >
                      <InlineText text={cell} />
                    </td>
                  ))}
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>

      {matrix.minimal_pair_test.length > 0 && (
        <div className="space-y-3">
          <h2 className="text-base font-semibold text-stone-900 dark:text-stone-100">
            最小対テスト
          </h2>
          {matrix.minimal_pair_test.map((pair) => (
            <div
              key={pair.pair_title}
              className="rounded-xl border border-stone-200 bg-white p-4 text-[0.9em] dark:border-stone-800 dark:bg-stone-900"
            >
              <p className="font-semibold text-stone-900 dark:text-stone-100">{pair.pair_title}</p>
              <p className="mt-2 text-emerald-700 dark:text-emerald-300">
                ○ <InlineText text={pair.sentence_valid} />
              </p>
              <p className="mt-1 text-rose-700 dark:text-rose-300">
                <InlineText text={pair.sentence_contrast} />
              </p>
              <p className="mt-2 text-[0.85em] text-stone-600 dark:text-stone-400">
                <InlineText text={pair.explanation} />
              </p>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

function readInitialCurriculumState(): {
  mode: 'units' | 'matrices'
  unitNumber: number
  lessonId: string
  matrixId: string
} {
  const defaultUnit = CURRICULUM_UNITS[0]?.unit_number ?? 1
  const defaultLesson = CURRICULUM_UNITS[0]?.lessons[0]?.lesson_id ?? 'L01'
  const defaultMatrix = SYNONYM_MATRICES[0]?.matrix_id ?? 'M01'

  if (typeof window === 'undefined') {
    return {
      mode: 'units',
      unitNumber: defaultUnit,
      lessonId: defaultLesson,
      matrixId: defaultMatrix,
    }
  }
  const params = new URLSearchParams(window.location.search)
  const matrixParam = params.get('matrix')
  if (matrixParam && SYNONYM_MATRICES.some((m) => m.matrix_id === matrixParam)) {
    return {
      mode: 'matrices',
      unitNumber: defaultUnit,
      lessonId: defaultLesson,
      matrixId: matrixParam,
    }
  }
  const lessonParam = params.get('lesson')
  if (lessonParam) {
    for (const unit of CURRICULUM_UNITS) {
      if (unit.lessons.some((l) => l.lesson_id === lessonParam)) {
        return {
          mode: 'units',
          unitNumber: unit.unit_number,
          lessonId: lessonParam,
          matrixId: defaultMatrix,
        }
      }
    }
  }
  return {
    mode: 'units',
    unitNumber: defaultUnit,
    lessonId: defaultLesson,
    matrixId: defaultMatrix,
  }
}

function syncCurriculumParam(paramsToSet: { lesson?: string; matrix?: string }): void {
  if (typeof window === 'undefined') {
    return
  }
  const url = new URL(window.location.href)
  url.searchParams.delete('lesson')
  url.searchParams.delete('matrix')
  if (paramsToSet.lesson) {
    url.searchParams.set('lesson', paramsToSet.lesson)
  } else if (paramsToSet.matrix) {
    url.searchParams.set('matrix', paramsToSet.matrix)
  }
  window.history.replaceState(null, '', url)
}

export function CurriculumView() {
  const {
    preferences: { fontSize },
  } = useReader()
  const initialState = React.useMemo(readInitialCurriculumState, [])
  const [mode, setMode] = React.useState<'units' | 'matrices'>(initialState.mode)
  const [unitNumber, setUnitNumber] = React.useState<number>(initialState.unitNumber)
  const [lessonId, setLessonId] = React.useState<string>(initialState.lessonId)
  const [matrixId, setMatrixId] = React.useState<string>(initialState.matrixId)
  const [searchQuery, setSearchQuery] = React.useState('')

  const selectLesson = React.useCallback((nextUnitNumber: number, nextLessonId: string) => {
    setUnitNumber(nextUnitNumber)
    setLessonId(nextLessonId)
    syncCurriculumParam({ lesson: nextLessonId })
    window.scrollTo({ top: 0 })
  }, [])

  const selectMatrix = React.useCallback((nextMatrixId: string) => {
    setMatrixId(nextMatrixId)
    syncCurriculumParam({ matrix: nextMatrixId })
    window.scrollTo({ top: 0 })
  }, [])

  const allLessons = React.useMemo(
    () =>
      CURRICULUM_UNITS.flatMap((unit) =>
        unit.lessons.map((lesson) => ({ unitNumber: unit.unit_number, lesson })),
      ),
    [],
  )

  const activeUnit =
    CURRICULUM_UNITS.find((u) => u.unit_number === unitNumber) ?? CURRICULUM_UNITS[0]
  const activeLesson =
    activeUnit?.lessons.find((l) => l.lesson_id === lessonId) ?? activeUnit?.lessons[0]
  const activeMatrix =
    SYNONYM_MATRICES.find((m) => m.matrix_id === matrixId) ?? SYNONYM_MATRICES[0]

  const activeGlobalIndex = activeLesson
    ? allLessons.findIndex((entry) => entry.lesson.lesson_id === activeLesson.lesson_id)
    : -1
  const prevEntry = activeGlobalIndex > 0 ? allLessons[activeGlobalIndex - 1] : undefined
  const nextEntry =
    activeGlobalIndex >= 0 && activeGlobalIndex < allLessons.length - 1
      ? allLessons[activeGlobalIndex + 1]
      : undefined

  const normalizedQuery = searchQuery.trim().toLowerCase()

  const matchingLessons = React.useMemo(() => {
    if (!normalizedQuery) {
      if (!activeUnit) {
        return []
      }
      return activeUnit.lessons.map((lesson) => ({ unitNumber: activeUnit.unit_number, lesson }))
    }
    return allLessons.filter(({ lesson }) => {
      if (
        lesson.lesson_id.toLowerCase().includes(normalizedQuery) ||
        lesson.renshuu_title.toLowerCase().includes(normalizedQuery) ||
        lesson.summary.toLowerCase().includes(normalizedQuery)
      ) {
        return true
      }
      return lesson.grammar_points.some(
        (gp) =>
          gp.pattern.toLowerCase().includes(normalizedQuery) ||
          gp.meaning_en.toLowerCase().includes(normalizedQuery),
      )
    })
  }, [activeUnit, allLessons, normalizedQuery])

  const matchingMatrices = React.useMemo(() => {
    if (!normalizedQuery) {
      return SYNONYM_MATRICES
    }
    return SYNONYM_MATRICES.filter(
      (matrix) =>
        matrix.matrix_id.toLowerCase().includes(normalizedQuery) ||
        matrix.title.toLowerCase().includes(normalizedQuery) ||
        matrix.theme.toLowerCase().includes(normalizedQuery),
    )
  }, [normalizedQuery])

  const modeOptions = React.useMemo<readonly SegmentedOption<'units' | 'matrices'>[]>(
    () => [
      { value: 'units', label: `単元 (${CURRICULUM_UNITS.length})` },
      { value: 'matrices', label: `類義表現 (${SYNONYM_MATRICES.length})` },
    ],
    [],
  )

  if (!activeUnit || !activeLesson || !activeMatrix) {
    return null
  }

  const sidebarHeader = (
    <div className="space-y-3">
      <div className="rounded-xl border border-stone-200 bg-white p-3.5 shadow-xs dark:border-stone-800 dark:bg-stone-900">
        <div className="flex items-center justify-between gap-2">
          <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-900 dark:bg-amber-950 dark:text-amber-300">
            JLPT N3
          </span>
          <span className="text-[11px] text-stone-500 dark:text-stone-400">
            全 {allLessons.length} 課
          </span>
        </div>
        <SegmentedControl
          value={mode}
          options={modeOptions}
          onChange={(nextMode) => {
            setMode(nextMode)
            syncCurriculumParam(
              nextMode === 'units'
                ? { lesson: activeLesson.lesson_id }
                : { matrix: activeMatrix.matrix_id },
            )
            window.scrollTo({ top: 0 })
          }}
          ariaLabel="カリキュラム表示切替"
          variant="panel"
          className="mt-3"
        />
      </div>

      <SearchInput
        value={searchQuery}
        onChange={setSearchQuery}
        placeholder="文法・意味・マトリクスを検索 (/)"
        ariaLabel="N3文法カリキュラムを検索"
      />
    </div>
  )

  const sidebarNav =
    mode === 'units' ? (
      <div className="space-y-4">
        {!normalizedQuery && (
          <label className="block">
            <span className="text-[11px] font-semibold tracking-wider text-stone-500 dark:text-stone-400">
              単元
            </span>
            <select
              aria-label="単元を選択"
              value={activeUnit.unit_number}
              onChange={(e) => {
                const nextNum = Number(e.target.value)
                const nextUnit = CURRICULUM_UNITS.find((u) => u.unit_number === nextNum)
                setUnitNumber(nextNum)
                if (nextUnit?.lessons[0]) {
                  setLessonId(nextUnit.lessons[0].lesson_id)
                  syncCurriculumParam({ lesson: nextUnit.lessons[0].lesson_id })
                }
              }}
              className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-sm text-stone-900 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-100"
            >
              {CURRICULUM_UNITS.map((unit) => (
                <option key={unit.unit_number} value={unit.unit_number}>
                  第{unit.unit_number}単元（全{unit.lessons.length}課）
                </option>
              ))}
            </select>
          </label>
        )}

        <nav
          aria-label="レッスン一覧"
          className="space-y-1 border-l border-stone-200 pl-3 text-sm dark:border-stone-800"
        >
          {matchingLessons.length === 0 ? (
            <p className="py-2 text-xs text-stone-500 dark:text-stone-400">
              該当するレッスンがありません
            </p>
          ) : (
            matchingLessons.map(({ unitNumber: uNum, lesson }) => {
              const isActive = lesson.lesson_id === activeLesson.lesson_id
              return (
                <button
                  key={lesson.lesson_id}
                  type="button"
                  onClick={() => selectLesson(uNum, lesson.lesson_id)}
                  aria-current={isActive ? 'page' : undefined}
                  className={`block w-full truncate rounded-md px-2 py-1 text-left transition-colors ${
                    isActive
                      ? 'bg-amber-50 font-semibold text-amber-950 dark:bg-amber-950/50 dark:text-amber-200'
                      : 'text-stone-600 hover:bg-stone-100 dark:text-stone-400 dark:hover:bg-stone-900'
                  }`}
                >
                  {lesson.lesson_id}: {lesson.renshuu_title}
                </button>
              )
            })
          )}
        </nav>
      </div>
    ) : (
      <nav
        aria-label="類義表現一覧"
        className="space-y-1 border-l border-stone-200 pl-3 text-sm dark:border-stone-800"
      >
        {matchingMatrices.length === 0 ? (
          <p className="py-2 text-xs text-stone-500 dark:text-stone-400">
            該当するマトリクスがありません
          </p>
        ) : (
          matchingMatrices.map((matrix) => {
            const isActive = matrix.matrix_id === activeMatrix.matrix_id
            return (
              <button
                key={matrix.matrix_id}
                type="button"
                onClick={() => selectMatrix(matrix.matrix_id)}
                aria-current={isActive ? 'page' : undefined}
                className={`block w-full truncate rounded-md px-2 py-1 text-left transition-colors ${
                  isActive
                    ? 'bg-amber-50 font-semibold text-amber-950 dark:bg-amber-950/50 dark:text-amber-200'
                    : 'text-stone-600 hover:bg-stone-100 dark:text-stone-400 dark:hover:bg-stone-900'
                }`}
              >
                {matrix.matrix_id}: {matrix.theme}
              </button>
            )
          })
        )}
      </nav>
    )

  const sidebarFooter = (
    <div className="border-t border-stone-200 pt-3 dark:border-stone-800">
      <a
        href="./renshuu-n3/"
        className="inline-flex items-center gap-1 text-xs font-medium text-stone-600 transition-colors hover:text-stone-950 dark:text-stone-400 dark:hover:text-stone-100"
      >
        旧Renshuu N3版を開く ↗
      </a>
      <p className="mt-0.5 text-[11px] text-stone-500 dark:text-stone-400">
        習熟度記録・相互リンク対応の保存版
      </p>
    </div>
  )

  return (
    <SidebarLayout
      sidebarHeader={sidebarHeader}
      sidebarNav={sidebarNav}
      sidebarFooter={sidebarFooter}
      mobileNavLabel={mode === 'units' ? '単元・レッスンを選ぶ' : '類義表現を選ぶ'}
    >
      <main className={`min-w-0 max-w-3xl ${READER_FONT_SIZE_CLASSES[fontSize]}`}>
        {mode === 'units' ? (
          <LessonView
            lesson={activeLesson}
            {...(prevEntry
              ? {
                  prevLabel: `${prevEntry.lesson.lesson_id}: ${prevEntry.lesson.renshuu_title}`,
                  onPrev: () => selectLesson(prevEntry.unitNumber, prevEntry.lesson.lesson_id),
                }
              : {})}
            {...(nextEntry
              ? {
                  nextLabel: `${nextEntry.lesson.lesson_id}: ${nextEntry.lesson.renshuu_title}`,
                  onNext: () => selectLesson(nextEntry.unitNumber, nextEntry.lesson.lesson_id),
                }
              : {})}
          />
        ) : (
          <MatrixView matrix={activeMatrix} />
        )}
      </main>
    </SidebarLayout>
  )
}
