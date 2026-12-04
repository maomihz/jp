import * as React from 'react'
import { InlineRenderer, parseInline, useReader } from '@jp/reader'
import type { ReaderFontSize } from '@jp/reader'
import { CURRICULUM_UNITS, SYNONYM_MATRICES } from './curriculum'
import type { CurriculumLesson, QuizQuestion, SynonymMatrix } from './curriculum'

const FONT_SIZE_CLASSES: Record<ReaderFontSize, string> = {
  sm: 'text-sm leading-relaxed',
  md: 'text-base leading-loose',
  lg: 'text-lg leading-loose',
}

function RubyTextLine({ text }: { text: string }) {
  const nodes = React.useMemo(() => parseInline(text), [text])
  return <InlineRenderer nodes={nodes} />
}

function LessonQuiz({ questions }: { questions: readonly QuizQuestion[] }) {
  const [selected, setSelected] = React.useState<Record<string, number>>({})

  if (questions.length === 0) {
    return null
  }

  return (
    <section className="mt-8 space-y-4 border-t border-stone-200 pt-6 dark:border-stone-800">
      <h4 className="text-base font-semibold text-stone-900 dark:text-stone-100">
        確認クイズ
      </h4>
      {questions.map((question, qIndex) => {
        const picked = selected[question.question_id]
        const answered = picked !== undefined
        const isCorrect = picked === question.correct_index

        return (
          <div
            key={question.question_id}
            className="rounded-lg border border-stone-200 bg-white p-4 dark:border-stone-800 dark:bg-stone-900"
          >
            <div className="mb-1 flex items-center justify-between text-xs text-stone-500 dark:text-stone-400">
              <span>Q{qIndex + 1} · {question.question_type}</span>
              {answered && (
                <span className={isCorrect ? 'font-semibold text-emerald-600 dark:text-emerald-400' : 'font-semibold text-rose-600 dark:text-rose-400'}>
                  {isCorrect ? '正解' : '不正解'}
                </span>
              )}
            </div>
            <p className="font-medium text-stone-950 dark:text-stone-50">
              <RubyTextLine text={question.prompt_ja_ruby} />
            </p>
            <p className="mt-1 text-xs text-stone-500 dark:text-stone-400">{question.context_en}</p>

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
                    key={cIndex}
                    type="button"
                    onClick={() =>
                      setSelected((prev) => ({ ...prev, [question.question_id]: cIndex }))
                    }
                    className={`rounded-md border px-3 py-2 text-left text-sm transition-colors ${buttonClass}`}
                  >
                    <RubyTextLine text={choice} />
                  </button>
                )
              })}
            </div>

            {answered && (
              <p className="mt-3 rounded-md bg-stone-50 p-3 text-xs leading-relaxed text-stone-700 dark:bg-stone-950 dark:text-stone-300">
                <RubyTextLine text={question.explanation} />
              </p>
            )}
          </div>
        )
      })}
    </section>
  )
}

function LessonView({ lesson }: { lesson: CurriculumLesson }) {
  return (
    <div className="space-y-6">
      <div className="border-b border-stone-200 pb-4 dark:border-stone-800">
        <span className="text-xs font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400">
          Lesson {lesson.lesson_number} · {lesson.lesson_id}
        </span>
        <h2 className="mt-1 text-2xl font-bold text-stone-950 dark:text-stone-50">
          {lesson.renshuu_title}
        </h2>
        <p className="mt-2 text-stone-700 dark:text-stone-300">
          <RubyTextLine text={lesson.summary} />
        </p>
        {lesson.study_tip && (
          <blockquote className="mt-3 border-l-2 border-stone-300 pl-3 text-sm text-stone-600 dark:border-stone-700 dark:text-stone-400">
            <RubyTextLine text={lesson.study_tip} />
          </blockquote>
        )}
      </div>

      <div className="space-y-8">
        {lesson.grammar_points.map((gp) => (
          <section
            key={gp.id}
            className="rounded-lg border border-stone-200 bg-white p-5 dark:border-stone-800 dark:bg-stone-900"
          >
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h3 className="text-xl font-bold text-stone-950 dark:text-stone-50">
                <RubyTextLine text={gp.pattern_ruby} />
              </h3>
              <span className="rounded bg-stone-100 px-2 py-0.5 text-xs font-medium text-stone-600 dark:bg-stone-800 dark:text-stone-300">
                {gp.register}
              </span>
            </div>
            <p className="mt-1 text-sm font-medium text-stone-700 dark:text-stone-300">
              {gp.meaning_en}
            </p>
            <p className="mt-3 text-sm leading-relaxed text-stone-700 dark:text-stone-300">
              <RubyTextLine text={gp.mental_model} />
            </p>

            {gp.formation.length > 0 && (
              <div className="mt-4 overflow-x-auto rounded border border-stone-200 dark:border-stone-800">
                <table className="w-full border-collapse text-left text-xs">
                  <thead className="bg-stone-100 text-stone-900 dark:bg-stone-800 dark:text-stone-100">
                    <tr>
                      <th scope="col" className="px-3 py-2 font-semibold">接続</th>
                      <th scope="col" className="px-3 py-2 font-semibold">形</th>
                    </tr>
                  </thead>
                  <tbody>
                    {gp.formation.map((rule, idx) => (
                      <tr key={idx} className="border-t border-stone-100 dark:border-stone-800">
                        <td className="px-3 py-2 font-medium text-stone-700 dark:text-stone-300">{rule.pos}</td>
                        <td className="px-3 py-2"><RubyTextLine text={rule.rule} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {gp.examples.length > 0 && (
              <ul className="mt-4 space-y-2.5">
                {gp.examples.map((ex, idx) => (
                  <li key={idx} className="rounded-md bg-stone-50 p-3 dark:bg-stone-950">
                    <p className="font-medium text-stone-950 dark:text-stone-50">
                      <RubyTextLine text={ex.ja_ruby} />
                    </p>
                    <p className="mt-0.5 text-xs text-stone-600 dark:text-stone-400">{ex.en}</p>
                  </li>
                ))}
              </ul>
            )}

            {gp.pitfalls.length > 0 && (
              <ul className="mt-4 list-disc space-y-1 pl-5 text-xs text-stone-600 dark:text-stone-400">
                {gp.pitfalls.map((pitfall, idx) => (
                  <li key={idx}>
                    <RubyTextLine text={pitfall} />
                  </li>
                ))}
              </ul>
            )}
          </section>
        ))}
      </div>

      <LessonQuiz questions={lesson.practice_quiz ?? []} />
    </div>
  )
}

function MatrixView({ matrix }: { matrix: SynonymMatrix }) {
  return (
    <div className="space-y-6">
      <div className="border-b border-stone-200 pb-4 dark:border-stone-800">
        <span className="text-xs font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400">
          {matrix.matrix_id} · {matrix.theme}
        </span>
        <h2 className="mt-1 text-2xl font-bold text-stone-950 dark:text-stone-50">
          {matrix.title}
        </h2>
        <p className="mt-2 text-sm leading-relaxed text-stone-700 dark:text-stone-300">
          <RubyTextLine text={matrix.decision_heuristic} />
        </p>
      </div>

      <div className="overflow-x-auto rounded-lg border border-stone-200 dark:border-stone-800">
        <table className="w-full border-collapse text-left text-sm">
          <thead className="bg-stone-100 text-stone-900 dark:bg-stone-900 dark:text-stone-100">
            <tr>
              {matrix.columns.map((col, idx) => (
                <th key={idx} scope="col" className="border-b border-stone-200 px-3 py-2 font-semibold dark:border-stone-800">
                  {col}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {matrix.rows.map((row, rIdx) => (
              <tr key={rIdx} className="border-b border-stone-100 last:border-b-0 dark:border-stone-800/70">
                {row.map((cell, cIdx) => (
                  <td key={cIdx} className="px-3 py-2 align-top">
                    <RubyTextLine text={cell} />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {matrix.minimal_pair_test.length > 0 && (
        <div className="space-y-3">
          <h3 className="text-base font-semibold text-stone-900 dark:text-stone-100">
            最小対テスト
          </h3>
          {matrix.minimal_pair_test.map((pair, idx) => (
            <div key={idx} className="rounded-lg border border-stone-200 bg-white p-4 text-sm dark:border-stone-800 dark:bg-stone-900">
              <p className="font-semibold text-stone-900 dark:text-stone-100">{pair.pair_title}</p>
              <p className="mt-2 text-emerald-700 dark:text-emerald-300">
                ○ <RubyTextLine text={pair.sentence_valid} />
              </p>
              <p className="mt-1 text-rose-700 dark:text-rose-300">
                <RubyTextLine text={pair.sentence_contrast} />
              </p>
              <p className="mt-2 text-xs text-stone-600 dark:text-stone-400">
                <RubyTextLine text={pair.explanation} />
              </p>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

export function CurriculumView() {
  const {
    preferences: { fontSize },
  } = useReader()
  const [mode, setMode] = React.useState<'units' | 'matrices'>('units')
  const [unitNumber, setUnitNumber] = React.useState<number>(CURRICULUM_UNITS[0]?.unit_number ?? 1)
  const [lessonId, setLessonId] = React.useState<string>(
    CURRICULUM_UNITS[0]?.lessons[0]?.lesson_id ?? 'L01',
  )
  const [matrixId, setMatrixId] = React.useState<string>(SYNONYM_MATRICES[0]?.matrix_id ?? 'M01')

  const activeUnit =
    CURRICULUM_UNITS.find((u) => u.unit_number === unitNumber) ?? CURRICULUM_UNITS[0]!
  const activeLesson =
    activeUnit.lessons.find((l) => l.lesson_id === lessonId) ?? activeUnit.lessons[0]!
  const activeMatrix =
    SYNONYM_MATRICES.find((m) => m.matrix_id === matrixId) ?? SYNONYM_MATRICES[0]!

  return (
    <div className="mx-auto grid max-w-6xl grid-cols-1 gap-8 px-4 py-8 lg:grid-cols-[260px_minmax(0,1fr)]">
      <aside className="space-y-5 lg:sticky lg:top-20 lg:max-h-[calc(100vh-6rem)] lg:overflow-y-auto">
        <div className="flex gap-1 rounded-md border border-stone-200 p-1 text-xs dark:border-stone-800">
          <button
            type="button"
            onClick={() => setMode('units')}
            className={`flex-1 rounded px-2 py-1 font-medium transition-colors ${
              mode === 'units'
                ? 'bg-stone-900 text-stone-50 dark:bg-stone-100 dark:text-stone-900'
                : 'text-stone-600 hover:bg-stone-100 dark:text-stone-400 dark:hover:bg-stone-900'
            }`}
          >
            単元 (12)
          </button>
          <button
            type="button"
            onClick={() => setMode('matrices')}
            className={`flex-1 rounded px-2 py-1 font-medium transition-colors ${
              mode === 'matrices'
                ? 'bg-stone-900 text-stone-50 dark:bg-stone-100 dark:text-stone-900'
                : 'text-stone-600 hover:bg-stone-100 dark:text-stone-400 dark:hover:bg-stone-900'
            }`}
          >
            類義表現 ({SYNONYM_MATRICES.length})
          </button>
        </div>

        {mode === 'units' ? (
          <div className="space-y-4">
            <label className="block">
              <span className="text-xs font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400">
                Unit
              </span>
              <select
                aria-label="Select unit"
                value={activeUnit.unit_number}
                onChange={(e) => {
                  const nextNum = Number(e.target.value)
                  const nextUnit = CURRICULUM_UNITS.find((u) => u.unit_number === nextNum)
                  setUnitNumber(nextNum)
                  if (nextUnit?.lessons[0]) {
                    setLessonId(nextUnit.lessons[0].lesson_id)
                  }
                }}
                className="mt-1 w-full rounded-md border border-stone-300 bg-white px-2.5 py-1.5 text-sm text-stone-900 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-100"
              >
                {CURRICULUM_UNITS.map((unit) => (
                  <option key={unit.unit_number} value={unit.unit_number}>
                    Unit {unit.unit_number} ({unit.lessons.length} lessons)
                  </option>
                ))}
              </select>
            </label>

            <nav aria-label="Unit lessons" className="space-y-1 border-l border-stone-200 pl-3 text-sm dark:border-stone-800">
              {activeUnit.lessons.map((lesson) => (
                <button
                  key={lesson.lesson_id}
                  type="button"
                  onClick={() => setLessonId(lesson.lesson_id)}
                  className={`block w-full truncate rounded px-2 py-1 text-left transition-colors ${
                    lesson.lesson_id === activeLesson.lesson_id
                      ? 'bg-stone-200 font-semibold text-stone-950 dark:bg-stone-800 dark:text-stone-50'
                      : 'text-stone-600 hover:bg-stone-100 dark:text-stone-400 dark:hover:bg-stone-900'
                  }`}
                >
                  {lesson.lesson_id}: {lesson.renshuu_title}
                </button>
              ))}
            </nav>
          </div>
        ) : (
          <nav aria-label="Synonym matrices" className="space-y-1 border-l border-stone-200 pl-3 text-sm dark:border-stone-800">
            {SYNONYM_MATRICES.map((matrix) => (
              <button
                key={matrix.matrix_id}
                type="button"
                onClick={() => setMatrixId(matrix.matrix_id)}
                className={`block w-full truncate rounded px-2 py-1 text-left transition-colors ${
                  matrix.matrix_id === activeMatrix.matrix_id
                    ? 'bg-stone-200 font-semibold text-stone-950 dark:bg-stone-800 dark:text-stone-50'
                    : 'text-stone-600 hover:bg-stone-100 dark:text-stone-400 dark:hover:bg-stone-900'
                }`}
              >
                {matrix.matrix_id}: {matrix.theme}
              </button>
            ))}
          </nav>
        )}
      </aside>

      <main className={`min-w-0 ${FONT_SIZE_CLASSES[fontSize]}`}>
        {mode === 'units' ? (
          <LessonView lesson={activeLesson} />
        ) : (
          <MatrixView matrix={activeMatrix} />
        )}
      </main>
    </div>
  )
}
