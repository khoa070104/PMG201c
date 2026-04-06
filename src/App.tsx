import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  APP_TITLE,
  LEARNING_PART_COUNT,
  MEMORY_SPACING_STEPS,
  MEMORY_TARGET_STREAK,
  PROGRESS_COOKIE_DAYS,
  PROGRESS_COOKIE_KEY,
  QUICK_TARGET_STREAK,
  TEST_QUESTION_COUNT,
  UI_TEXT,
} from './constants'
import { useQuestions } from './hooks/useQuestions'
import type { QuestionItem, StudyMode } from './types'
import ftesLogo from '../logo.png'

function random50(questions: QuestionItem[]) {
  const shuffled = [...questions].sort(() => Math.random() - 0.5)
  return shuffled.slice(0, Math.min(TEST_QUESTION_COUNT, shuffled.length))
}

interface ProgressCookieData {
  mode: StudyMode
  flashIndex: number
  quickStreaks: Record<number, number>
  memoryStreaks: Record<number, number>
  quickPartIndex: number
  memoryPartIndex: number
  quickQueue: number[]
  memoryQueue: number[]
  testAnswers: Record<number, string>
  testSetIds: number[]
  testIndex: number
  testSubmitted: boolean
}

const DEFAULT_PROGRESS: ProgressCookieData = {
  mode: 'flashcard',
  flashIndex: 0,
  quickStreaks: {},
  memoryStreaks: {},
  quickPartIndex: 0,
  memoryPartIndex: 0,
  quickQueue: [],
  memoryQueue: [],
  testAnswers: {},
  testSetIds: [],
  testIndex: 0,
  testSubmitted: false,
}

function buildQuestionParts(ids: number[]) {
  const chunkSize = Math.ceil(ids.length / LEARNING_PART_COUNT)
  return Array.from({ length: LEARNING_PART_COUNT }, (_, idx) => {
    const start = idx * chunkSize
    return ids.slice(start, start + chunkSize)
  })
}

function insertAt(queue: number[], id: number, position: number) {
  const next = [...queue]
  const normalizedPos = Math.max(0, Math.min(position, next.length))
  next.splice(normalizedPos, 0, id)
  return next
}

function readProgressCookie(): ProgressCookieData {
  const all = document.cookie.split(';').map((part) => part.trim())
  const target = all.find((part) => part.startsWith(`${PROGRESS_COOKIE_KEY}=`))
  if (!target) return DEFAULT_PROGRESS

  try {
    const raw = decodeURIComponent(target.substring(PROGRESS_COOKIE_KEY.length + 1))
    const parsed = JSON.parse(raw) as Partial<ProgressCookieData>
    return {
      mode: parsed.mode ?? DEFAULT_PROGRESS.mode,
      flashIndex: Math.max(0, parsed.flashIndex ?? 0),
      quickStreaks: parsed.quickStreaks ?? {},
      memoryStreaks: parsed.memoryStreaks ?? {},
      quickPartIndex: Math.max(0, parsed.quickPartIndex ?? 0),
      memoryPartIndex: Math.max(0, parsed.memoryPartIndex ?? 0),
      quickQueue: parsed.quickQueue ?? [],
      memoryQueue: parsed.memoryQueue ?? [],
      testAnswers: parsed.testAnswers ?? {},
      testSetIds: parsed.testSetIds ?? [],
      testIndex: Math.max(0, parsed.testIndex ?? 0),
      testSubmitted: Boolean(parsed.testSubmitted),
    }
  } catch {
    return DEFAULT_PROGRESS
  }
}

function writeProgressCookie(value: ProgressCookieData) {
  const expiresAt = new Date()
  expiresAt.setDate(expiresAt.getDate() + PROGRESS_COOKIE_DAYS)
  const encoded = encodeURIComponent(JSON.stringify(value))
  document.cookie = `${PROGRESS_COOKIE_KEY}=${encoded}; expires=${expiresAt.toUTCString()}; path=/; SameSite=Lax`
}

function App() {
  const { questions, loading, error } = useQuestions()
  const initialProgress = useMemo(() => readProgressCookie(), [])
  const [mode, setMode] = useState<StudyMode>(initialProgress.mode)
  const [flashIndex, setFlashIndex] = useState(initialProgress.flashIndex)
  const [flipped, setFlipped] = useState(false)
  const [quickStreaks, setQuickStreaks] = useState<Record<number, number>>(initialProgress.quickStreaks)
  const [memoryStreaks, setMemoryStreaks] = useState<Record<number, number>>(
    initialProgress.memoryStreaks,
  )
  const [quickPartIndex, setQuickPartIndex] = useState(initialProgress.quickPartIndex)
  const [memoryPartIndex, setMemoryPartIndex] = useState(initialProgress.memoryPartIndex)
  const [quickQueue, setQuickQueue] = useState<number[]>(initialProgress.quickQueue)
  const [memoryQueue, setMemoryQueue] = useState<number[]>(initialProgress.memoryQueue)
  const [quickSelected, setQuickSelected] = useState('')
  const [memorySelected, setMemorySelected] = useState('')
  const [quickFeedback, setQuickFeedback] = useState<{
    questionId: number
    correct: boolean
    answerKey: string
  } | null>(null)
  const [memoryFeedback, setMemoryFeedback] = useState<{
    questionId: number
    correct: boolean
    answerKey: string
  } | null>(null)
  const [testSet, setTestSet] = useState<QuestionItem[]>([])
  const [testAnswers, setTestAnswers] = useState<Record<number, string>>(initialProgress.testAnswers)
  const [testIndex, setTestIndex] = useState(initialProgress.testIndex)
  const [testSubmitted, setTestSubmitted] = useState(initialProgress.testSubmitted)
  const restoredRef = useRef(false)
  const [quickPending, setQuickPending] = useState<{
    questionId: number
    isCorrect: boolean
    nextStreak: number
  } | null>(null)
  const [memoryPending, setMemoryPending] = useState<{
    questionId: number
    isCorrect: boolean
    nextStreak: number
  } | null>(null)

  const current = questions[flashIndex] ?? null
  const questionIdMap = useMemo(() => new Map(questions.map((q) => [q.id, q])), [questions])
  const questionParts = useMemo(
    () => buildQuestionParts(questions.map((q) => q.id)),
    [questions],
  )
  const quickCurrent = questionIdMap.get(quickQueue[0]) ?? null
  const memoryCurrent = questionIdMap.get(memoryQueue[0]) ?? null
  const quickProgress = useMemo(
    () => questions.filter((q) => (quickStreaks[q.id] ?? 0) >= QUICK_TARGET_STREAK).length,
    [questions, quickStreaks],
  )
  const memoryDone = useMemo(
    () => questions.filter((q) => (memoryStreaks[q.id] ?? 0) >= MEMORY_TARGET_STREAK).length,
    [memoryStreaks, questions],
  )
  const flashProgressPercent = questions.length ? ((flashIndex + 1) / questions.length) * 100 : 0
  const quickProgressPercent = questions.length ? (quickProgress / questions.length) * 100 : 0
  const memoryProgressPercent = questions.length ? (memoryDone / questions.length) * 100 : 0
  const testProgressPercent = testSet.length
    ? (Object.keys(testAnswers).length / testSet.length) * 100
    : 0
  const testCurrent = testSet[testIndex] ?? null
  const quickFeedbackVisible = Boolean(
    quickCurrent && quickFeedback && quickFeedback.questionId === quickCurrent.id,
  )
  const memoryFeedbackVisible = Boolean(
    memoryCurrent && memoryFeedback && memoryFeedback.questionId === memoryCurrent.id,
  )
  const score = useMemo(() => {
    if (!testSet.length) return 0
    return testSet.reduce((total, question) => {
      if (question.answerKey && testAnswers[question.id] === question.answerKey) {
        return total + 1
      }
      return total
    }, 0)
  }, [testAnswers, testSet])

  const createTest = () => {
    const selected = random50(questions)
    setTestSet(selected)
    setTestAnswers({})
    setTestIndex(0)
    setTestSubmitted(false)
  }

  const loadQuickPart = useCallback(
    (partIdx: number) => {
      const part = questionParts[partIdx] ?? []
      setQuickPartIndex(partIdx)
      setQuickQueue(part)
      setQuickSelected('')
      setQuickFeedback(null)
      setQuickPending(null)
    },
    [questionParts],
  )

  const loadMemoryPart = useCallback(
    (partIdx: number) => {
      const part = questionParts[partIdx] ?? []
      setMemoryPartIndex(partIdx)
      setMemoryQueue(part)
      setMemorySelected('')
      setMemoryFeedback(null)
      setMemoryPending(null)
    },
    [questionParts],
  )

  const answerQuick = (selectedKey?: string) => {
    const resolvedSelected = selectedKey ?? quickSelected
    if (!quickCurrent || !resolvedSelected || !quickCurrent.answerKey) return
    if (quickPending?.questionId === quickCurrent.id) return

    const isCorrect = resolvedSelected === quickCurrent.answerKey
    const currentStreak = quickStreaks[quickCurrent.id] ?? 0
    const nextStreak = isCorrect ? currentStreak + 1 : 0

    setQuickSelected(resolvedSelected)
    setQuickStreaks((prev) => ({ ...prev, [quickCurrent.id]: nextStreak }))
    setQuickFeedback({ questionId: quickCurrent.id, correct: isCorrect, answerKey: quickCurrent.answerKey })
    setQuickPending({
      questionId: quickCurrent.id,
      isCorrect,
      nextStreak,
    })
  }

  const answerMemory = (selectedKey?: string) => {
    const resolvedSelected = selectedKey ?? memorySelected
    if (!memoryCurrent || !resolvedSelected || !memoryCurrent.answerKey) return
    if (memoryPending?.questionId === memoryCurrent.id) return

    const isCorrect = resolvedSelected === memoryCurrent.answerKey
    const currentStreak = memoryStreaks[memoryCurrent.id] ?? 0
    const nextStreak = isCorrect ? currentStreak + 1 : 0

    setMemorySelected(resolvedSelected)
    setMemoryStreaks((prev) => ({ ...prev, [memoryCurrent.id]: nextStreak }))
    setMemoryFeedback({
      questionId: memoryCurrent.id,
      correct: isCorrect,
      answerKey: memoryCurrent.answerKey,
    })
    setMemoryPending({
      questionId: memoryCurrent.id,
      isCorrect,
      nextStreak,
    })
  }

  const moveQuickNext = useCallback(() => {
    setQuickQueue((prev) => {
      if (prev.length === 0) return prev
      const [head, ...rest] = prev
      if (!quickPending || quickPending.questionId !== head) return prev
      if (quickPending.isCorrect) {
        if (quickPending.nextStreak >= QUICK_TARGET_STREAK) return rest
        return [...rest, head]
      }
      return insertAt(rest, head, Math.min(1, rest.length))
    })
    setQuickSelected('')
    setQuickFeedback(null)
    setQuickPending(null)
  }, [quickPending])

  const moveMemoryNext = useCallback(() => {
    setMemoryQueue((prev) => {
      if (prev.length === 0) return prev
      const [head, ...rest] = prev
      if (!memoryPending || memoryPending.questionId !== head) return prev
      if (memoryPending.isCorrect) {
        if (memoryPending.nextStreak >= MEMORY_TARGET_STREAK) return rest
        const spacing =
          MEMORY_SPACING_STEPS[
            Math.min(memoryPending.nextStreak - 1, MEMORY_SPACING_STEPS.length - 1)
          ]
        return insertAt(rest, head, Math.min(spacing, rest.length))
      }
      return insertAt(rest, head, Math.min(1, rest.length))
    })
    setMemorySelected('')
    setMemoryFeedback(null)
    setMemoryPending(null)
  }, [memoryPending])

  const goPrevQuestion = useCallback(() => {
    if (mode === 'test') {
      setTestIndex((value) => Math.max(0, value - 1))
      return
    }
    if (mode === 'quick') {
      setQuickFeedback(null)
      setQuickPending(null)
      setQuickSelected('')
      setQuickQueue((prev) => {
        if (prev.length <= 1) return prev
        const last = prev[prev.length - 1]
        return [last, ...prev.slice(0, -1)]
      })
      return
    }
    if (mode === 'memory') {
      setMemoryFeedback(null)
      setMemoryPending(null)
      setMemorySelected('')
      setMemoryQueue((prev) => {
        if (prev.length <= 1) return prev
        const last = prev[prev.length - 1]
        return [last, ...prev.slice(0, -1)]
      })
      return
    }
    setFlashIndex((value) => Math.max(0, value - 1))
    setFlipped(false)
  }, [mode])

  const goNextQuestion = useCallback(() => {
    if (mode === 'test') {
      setTestIndex((value) => Math.min(testSet.length - 1, value + 1))
      return
    }
    if (mode === 'quick') {
      if (quickPending && quickCurrent && quickPending.questionId === quickCurrent.id) {
        moveQuickNext()
        return
      }
      setQuickFeedback(null)
      setQuickSelected('')
      setQuickQueue((prev) => {
        if (prev.length <= 1) return prev
        const [first, ...rest] = prev
        return [...rest, first]
      })
      return
    }
    if (mode === 'memory') {
      if (memoryPending && memoryCurrent && memoryPending.questionId === memoryCurrent.id) {
        moveMemoryNext()
        return
      }
      setMemoryFeedback(null)
      setMemorySelected('')
      setMemoryQueue((prev) => {
        if (prev.length <= 1) return prev
        const [first, ...rest] = prev
        return [...rest, first]
      })
      return
    }
    setFlashIndex((value) => Math.min(questions.length - 1, value + 1))
    setFlipped(false)
  }, [
    memoryCurrent,
    memoryPending,
    mode,
    moveMemoryNext,
    moveQuickNext,
    questions.length,
    quickCurrent,
    quickPending,
    testSet.length,
  ])

  useEffect(() => {
    if (!questions.length || restoredRef.current) return
    restoredRef.current = true

    const idMap = new Map(questions.map((q) => [q.id, q]))
    const restoredQuestions = initialProgress.testSetIds
      .map((id) => idMap.get(id))
      .filter((q): q is QuestionItem => Boolean(q))
    const timeoutId = window.setTimeout(() => {
      setTestSet(restoredQuestions)
      setFlashIndex((prev) => Math.min(prev, Math.max(questions.length - 1, 0)))
      setTestIndex((prev) => Math.min(prev, Math.max(restoredQuestions.length - 1, 0)))

      const restoredQuickQueue = initialProgress.quickQueue.filter((id) => idMap.has(id))
      const restoredMemoryQueue = initialProgress.memoryQueue.filter((id) => idMap.has(id))
      setQuickQueue(restoredQuickQueue.length ? restoredQuickQueue : questionParts[0] ?? [])
      setMemoryQueue(restoredMemoryQueue.length ? restoredMemoryQueue : questionParts[0] ?? [])
      setQuickPartIndex(Math.min(initialProgress.quickPartIndex, LEARNING_PART_COUNT - 1))
      setMemoryPartIndex(Math.min(initialProgress.memoryPartIndex, LEARNING_PART_COUNT - 1))
    }, 0)

    return () => window.clearTimeout(timeoutId)
  }, [initialProgress, questionParts, questions])

  useEffect(() => {
    if (!questions.length || !restoredRef.current || quickQueue.length > 0) return
    const nextPart = quickPartIndex + 1
    if (nextPart < LEARNING_PART_COUNT && (questionParts[nextPart]?.length ?? 0) > 0) {
      const timeoutId = window.setTimeout(() => loadQuickPart(nextPart), 0)
      return () => window.clearTimeout(timeoutId)
    }
  }, [loadQuickPart, questionParts, questions.length, quickPartIndex, quickQueue.length])

  useEffect(() => {
    if (!questions.length || !restoredRef.current || memoryQueue.length > 0) return
    const nextPart = memoryPartIndex + 1
    if (nextPart < LEARNING_PART_COUNT && (questionParts[nextPart]?.length ?? 0) > 0) {
      const timeoutId = window.setTimeout(() => loadMemoryPart(nextPart), 0)
      return () => window.clearTimeout(timeoutId)
    }
  }, [loadMemoryPart, memoryPartIndex, memoryQueue.length, questionParts, questions.length])

  useEffect(() => {
    if (!questions.length) return
    writeProgressCookie({
      mode,
      flashIndex,
      quickStreaks,
      memoryStreaks,
      quickPartIndex,
      memoryPartIndex,
      quickQueue,
      memoryQueue,
      testAnswers,
      testSetIds: testSet.map((item) => item.id),
      testIndex,
      testSubmitted,
    })
  }, [
    flashIndex,
    memoryStreaks,
    mode,
    quickPartIndex,
    quickQueue,
    quickStreaks,
    questions.length,
    memoryPartIndex,
    memoryQueue,
    testAnswers,
    testIndex,
    testSet,
    testSubmitted,
  ])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return

      const target = event.target as HTMLElement | null
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return
      }

      if (mode === 'test' && !testSet.length) return
      event.preventDefault()

      if (event.key === 'ArrowLeft') goPrevQuestion()
      if (event.key === 'ArrowRight') goNextQuestion()
    }

    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [goNextQuestion, goPrevQuestion, mode, testSet.length])

  if (loading) return <main className="container">{UI_TEXT.loading}</main>
  if (error) return <main className="container">{UI_TEXT.loadError}</main>
  if (questions.length === 0) return <main className="container">{UI_TEXT.noQuestions}</main>

  return (
    <main className="container">
      <h1>{APP_TITLE}</h1>
      <p className="sub">Tổng số câu hỏi: {questions.length}</p>

      <nav className="tabs">
        <div className="tabs-actions">
          <button onClick={() => setMode('flashcard')}>{UI_TEXT.flashcard}</button>
          <button onClick={() => setMode('quick')}>{UI_TEXT.quickStudy}</button>
          <button onClick={() => setMode('memory')}>{UI_TEXT.memoryStudy}</button>
          <button onClick={() => setMode('test')}>{UI_TEXT.test}</button>
        </div>
        <a
          className="tabs-logo-link"
          href="https://ftes.vn"
          target="_blank"
          rel="noreferrer"
          aria-label="Đi tới FTES.VN"
        >
          <img src={ftesLogo} alt="FTES logo" className="tabs-logo" />
        </a>
      </nav>

      {mode === 'flashcard' && current && (
        <section className="card">
          <h2>#{flashIndex + 1}</h2>
          <div className="progress-nav-row">
            <div className="progress-wrap">
              <div className="progress-track">
                <div className="progress-fill" style={{ width: `${flashProgressPercent}%` }} />
              </div>
              <span className="progress-label">{Math.round(flashProgressPercent)}%</span>
            </div>
            <div className="nav-inline">
              <button className="nav-arrow" onClick={goPrevQuestion}>
                ←
              </button>
              <button className="nav-arrow" onClick={goNextQuestion}>
                →
              </button>
            </div>
          </div>
          <div
            className={`flip-card ${flipped ? 'flipped' : ''}`}
            onClick={() => setFlipped((v) => !v)}
            role="button"
            tabIndex={0}
            onKeyDown={(event) => {
              if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault()
                setFlipped((v) => !v)
              }
            }}
          >
            <div className="flip-card-inner">
              <article className="flip-face flip-front">
                <p>{current.text}</p>
                <ul>
                  {current.options.map((opt) => (
                    <li key={opt.key}>
                      <b>{opt.key}.</b> {opt.text}
                    </li>
                  ))}
                </ul>
              </article>

              <article className="flip-face flip-back">
                <p>{current.text}</p>
                <p className="answer-text">
                  Đáp án đúng: <b>{current.answerKey ?? 'N/A'}</b>
                </p>
                {current.answerText && <p>{current.answerText}</p>}
              </article>
            </div>
          </div>
          <div className="actions">
            <button onClick={() => setFlipped((v) => !v)}>{flipped ? 'Mặt trước' : 'Lật thẻ'}</button>
          </div>
        </section>
      )}

      {mode === 'quick' && quickCurrent && (
        <section className="card">
          <h2>
            Ghi nhớ nhanh - Part {Math.min(quickPartIndex + 1, LEARNING_PART_COUNT)}/
            {LEARNING_PART_COUNT}
          </h2>
          <div className="progress-nav-row">
            <div className="progress-wrap">
              <div className="progress-track">
                <div className="progress-fill" style={{ width: `${quickProgressPercent}%` }} />
              </div>
              <span className="progress-label">{Math.round(quickProgressPercent)}%</span>
            </div>
            <div className="nav-inline">
              <button className="nav-arrow" onClick={goPrevQuestion}>
                ←
              </button>
              <button className="nav-arrow" onClick={goNextQuestion}>
                →
              </button>
            </div>
          </div>
          <p>
            Đã thuộc: {quickProgress}/{questions.length} | Cần đúng liên tiếp: {QUICK_TARGET_STREAK}
          </p>
          <p>{quickCurrent.text}</p>
          <ul className="learn-options">
            {quickCurrent.options.map((opt) => (
              <li
                key={opt.key}
                className={
                  quickFeedbackVisible
                    ? quickFeedback?.answerKey === opt.key
                      ? 'learn-option correct'
                      : quickSelected === opt.key
                        ? 'learn-option wrong'
                        : 'learn-option'
                    : quickSelected === opt.key
                      ? 'learn-option selected'
                      : 'learn-option'
                }
              >
                <b>{opt.key}.</b> {opt.text}
              </li>
            ))}
          </ul>
          {quickFeedbackVisible && quickFeedback && (
            <p className={quickFeedback.correct ? 'feedback-ok' : 'feedback-wrong'}>
              {quickFeedback.correct
                ? 'Đúng! Câu này được tăng streak.'
                : `Sai. Đáp án đúng: ${quickFeedback.answerKey}`}
            </p>
          )}
          <div className="actions">
            {quickCurrent.options.map((opt) => (
              <button
                key={opt.key}
                onClick={() => {
                  answerQuick(opt.key)
                }}
                disabled={Boolean(quickPending && quickPending.questionId === quickCurrent.id)}
              >
                Chọn {opt.key}
              </button>
            ))}
            <button
              onClick={goNextQuestion}
              disabled={!(quickPending && quickPending.questionId === quickCurrent.id)}
            >
              Câu kế tiếp
            </button>
          </div>
        </section>
      )}
      {mode === 'quick' && !quickCurrent && (
        <section className="card">
          <h2>Ghi nhớ nhanh hoàn tất</h2>
          <p>Bạn đã hoàn thành toàn bộ 5 phần với tiêu chí đúng liên tiếp.</p>
        </section>
      )}

      {mode === 'memory' && memoryCurrent && (
        <section className="card">
          <h2>
            Ghi nhớ lâu - Part {Math.min(memoryPartIndex + 1, LEARNING_PART_COUNT)}/
            {LEARNING_PART_COUNT}
          </h2>
          <div className="progress-nav-row">
            <div className="progress-wrap">
              <div className="progress-track">
                <div className="progress-fill" style={{ width: `${memoryProgressPercent}%` }} />
              </div>
              <span className="progress-label">{Math.round(memoryProgressPercent)}%</span>
            </div>
            <div className="nav-inline">
              <button className="nav-arrow" onClick={goPrevQuestion}>
                ←
              </button>
              <button className="nav-arrow" onClick={goNextQuestion}>
                →
              </button>
            </div>
          </div>
          <p>
            Đã thuộc chắc: {memoryDone}/{questions.length} | Mục tiêu streak: {MEMORY_TARGET_STREAK}
          </p>
          <p>{memoryCurrent.text}</p>
          <ul className="learn-options">
            {memoryCurrent.options.map((opt) => (
              <li
                key={opt.key}
                className={
                  memoryFeedbackVisible
                    ? memoryFeedback?.answerKey === opt.key
                      ? 'learn-option correct'
                      : memorySelected === opt.key
                        ? 'learn-option wrong'
                        : 'learn-option'
                    : memorySelected === opt.key
                      ? 'learn-option selected'
                      : 'learn-option'
                }
              >
                <b>{opt.key}.</b> {opt.text}
              </li>
            ))}
          </ul>
          {memoryFeedbackVisible && memoryFeedback && (
            <p className={memoryFeedback.correct ? 'feedback-ok' : 'feedback-wrong'}>
              {memoryFeedback.correct
                ? 'Đúng! Câu sẽ quay lại theo chu kỳ giãn cách.'
                : `Sai. Đáp án đúng: ${memoryFeedback.answerKey}`}
            </p>
          )}
          <div className="actions">
            {memoryCurrent.options.map((opt) => (
              <button
                key={opt.key}
                onClick={() => {
                  answerMemory(opt.key)
                }}
                disabled={Boolean(memoryPending && memoryPending.questionId === memoryCurrent.id)}
              >
                Chọn {opt.key}
              </button>
            ))}
            <button
              onClick={goNextQuestion}
              disabled={!(memoryPending && memoryPending.questionId === memoryCurrent.id)}
            >
              Câu kế tiếp
            </button>
          </div>
        </section>
      )}
      {mode === 'memory' && !memoryCurrent && (
        <section className="card">
          <h2>Ghi nhớ lâu hoàn tất</h2>
          <p>Bạn đã qua toàn bộ phần học theo cơ chế lặp lại giãn cách.</p>
        </section>
      )}

      {mode === 'test' && (
        <section className="card">
          <div className="actions">
            <button onClick={createTest}>Tạo đề 50 câu</button>
            {testSet.length > 0 && (
              <button onClick={() => setTestSubmitted(true)}>
                Nộp bài
              </button>
            )}
          </div>
          {testSet.length > 0 && (
            <>
              <div className="progress-nav-row">
                <div className="progress-wrap">
                  <div className="progress-track">
                    <div className="progress-fill" style={{ width: `${testProgressPercent}%` }} />
                  </div>
                  <span className="progress-label">{Math.round(testProgressPercent)}%</span>
                </div>
                <div className="nav-inline">
                  <button className="nav-arrow" onClick={goPrevQuestion}>
                    ←
                  </button>
                  <button className="nav-arrow" onClick={goNextQuestion}>
                    →
                  </button>
                </div>
              </div>
              <div className="test-grid">
                {testSet.map((q, idx) => {
                  const selected = testAnswers[q.id]
                  const isCorrect = testSubmitted && q.answerKey && selected === q.answerKey
                  const isWrong = testSubmitted && selected && q.answerKey && selected !== q.answerKey
                  return (
                    <button
                      key={q.id}
                      className={`test-grid-item ${testIndex === idx ? 'active' : ''} ${
                        selected ? 'answered' : ''
                      } ${isCorrect ? 'correct' : ''} ${isWrong ? 'wrong' : ''}`}
                      onClick={() => setTestIndex(idx)}
                    >
                      {idx + 1}
                    </button>
                  )
                })}
              </div>
            </>
          )}
          {testCurrent && (
            <article className="test-item" key={testCurrent.id}>
              <h3>
                Câu {testIndex + 1}. {testCurrent.text}
              </h3>
              {testCurrent.options.map((opt) => {
                const selectedAnswer = testAnswers[testCurrent.id]
                const selected = selectedAnswer === opt.key
                const showCorrectWhenWrong = Boolean(
                  testSubmitted &&
                    selectedAnswer &&
                    testCurrent.answerKey &&
                    selectedAnswer !== testCurrent.answerKey &&
                    testCurrent.answerKey === opt.key,
                )
                const wrong = Boolean(
                  testSubmitted &&
                    selected &&
                    testCurrent.answerKey &&
                    testCurrent.answerKey !== opt.key,
                )
                return (
                  <label
                    key={opt.key}
                    className={`option ${selected ? 'selected' : ''} ${showCorrectWhenWrong ? 'correct-when-wrong' : ''} ${wrong ? 'wrong' : ''}`}
                  >
                    <input
                      type="radio"
                      name={`q-${testCurrent.id}`}
                      checked={selected}
                      disabled={testSubmitted}
                      onChange={() =>
                        setTestAnswers((prev) => ({ ...prev, [testCurrent.id]: opt.key }))
                      }
                    />
                    {opt.key}. {opt.text}
                  </label>
                )
              })}
              {testSubmitted && testCurrent.answerKey && (
                <p className="sub">
                  Đáp án đúng: <b>{testCurrent.answerKey}</b>
                </p>
              )}
            </article>
          )}
          {testSet.length > 0 && (
            <p className="sub">
              Đã chọn: {Object.keys(testAnswers).length}/{testSet.length}
            </p>
          )}
          {testSubmitted && testSet.length > 0 && (
            <p className="sub">
              Điểm: <b>{score}</b> / {testSet.length}
            </p>
          )}
        </section>
      )}

      <footer className="footer">
        <p>
          Mua ngay khóa học PMG201c tại <b>FTES.VN</b>
        </p>
        <a
          href="https://www.facebook.com/ftes.edu"
          target="_blank"
          rel="noreferrer"
        >
          Fanpage FTES
        </a>
      </footer>
    </main>
  )
}

export default App
