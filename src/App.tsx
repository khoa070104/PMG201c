import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  APP_TITLE,
  PROGRESS_COOKIE_DAYS,
  PROGRESS_COOKIE_KEY,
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
  quickDone: Record<number, boolean>
  memoryPoint: Record<number, number>
  testAnswers: Record<number, string>
  testSetIds: number[]
  testIndex: number
  testSubmitted: boolean
}

const DEFAULT_PROGRESS: ProgressCookieData = {
  mode: 'flashcard',
  flashIndex: 0,
  quickDone: {},
  memoryPoint: {},
  testAnswers: {},
  testSetIds: [],
  testIndex: 0,
  testSubmitted: false,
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
      quickDone: parsed.quickDone ?? {},
      memoryPoint: parsed.memoryPoint ?? {},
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
  const [quickDone, setQuickDone] = useState<Record<number, boolean>>(initialProgress.quickDone)
  const [memoryPoint, setMemoryPoint] = useState<Record<number, number>>(initialProgress.memoryPoint)
  const [testSet, setTestSet] = useState<QuestionItem[]>([])
  const [testAnswers, setTestAnswers] = useState<Record<number, string>>(initialProgress.testAnswers)
  const [testIndex, setTestIndex] = useState(initialProgress.testIndex)
  const [testSubmitted, setTestSubmitted] = useState(initialProgress.testSubmitted)
  const restoredRef = useRef(false)

  const current = questions[flashIndex] ?? null
  const quickProgress = Object.values(quickDone).filter(Boolean).length
  const memoryDone = useMemo(
    () => questions.filter((q) => (memoryPoint[q.id] ?? 0) >= 2).length,
    [memoryPoint, questions],
  )
  const flashProgressPercent = questions.length ? ((flashIndex + 1) / questions.length) * 100 : 0
  const quickProgressPercent = questions.length ? (quickProgress / questions.length) * 100 : 0
  const memoryProgressPercent = questions.length ? (memoryDone / questions.length) * 100 : 0
  const testProgressPercent = testSet.length
    ? (Object.keys(testAnswers).length / testSet.length) * 100
    : 0
  const testCurrent = testSet[testIndex] ?? null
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

  const goPrevQuestion = useCallback(() => {
    if (mode === 'test') {
      setTestIndex((value) => Math.max(0, value - 1))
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
    setFlashIndex((value) => Math.min(questions.length - 1, value + 1))
    setFlipped(false)
  }, [mode, questions.length, testSet.length])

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
    }, 0)

    return () => window.clearTimeout(timeoutId)
  }, [initialProgress.testSetIds, questions])

  useEffect(() => {
    if (!questions.length) return
    writeProgressCookie({
      mode,
      flashIndex,
      quickDone,
      memoryPoint,
      testAnswers,
      testSetIds: testSet.map((item) => item.id),
      testIndex,
      testSubmitted,
    })
  }, [
    flashIndex,
    memoryPoint,
    mode,
    quickDone,
    questions.length,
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
          <div className="progress-wrap">
            <div className="progress-track">
              <div className="progress-fill" style={{ width: `${flashProgressPercent}%` }} />
            </div>
            <span className="progress-label">{Math.round(flashProgressPercent)}%</span>
          </div>
          <div className="card-nav-shell">
            <button className="nav-arrow" onClick={goPrevQuestion}>
              ←
            </button>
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
            <button className="nav-arrow" onClick={goNextQuestion}>
              →
            </button>
          </div>
          <div className="actions">
            <button onClick={() => setFlipped((v) => !v)}>{flipped ? 'Mặt trước' : 'Lật thẻ'}</button>
          </div>
        </section>
      )}

      {mode === 'quick' && current && (
        <section className="card">
          <h2>
            Tiến độ: {quickProgress}/{questions.length}
          </h2>
          <div className="progress-wrap">
            <div className="progress-track">
              <div className="progress-fill" style={{ width: `${quickProgressPercent}%` }} />
            </div>
            <span className="progress-label">{Math.round(quickProgressPercent)}%</span>
          </div>
          <div className="card-nav-shell">
            <button className="nav-arrow" onClick={goPrevQuestion}>
              ←
            </button>
            <div className="card-nav-content">
              <p>{current.text}</p>
              <ul>
                {current.options.map((opt) => (
                  <li key={opt.key}>
                    <b>{opt.key}.</b> {opt.text}
                  </li>
                ))}
              </ul>
            </div>
            <button className="nav-arrow" onClick={goNextQuestion}>
              →
            </button>
          </div>
          <div className="actions">
            <button onClick={() => setQuickDone((prev) => ({ ...prev, [current.id]: false }))}>
              Chưa nhớ
            </button>
            <button onClick={() => setQuickDone((prev) => ({ ...prev, [current.id]: true }))}>
              Đã nhớ
            </button>
          </div>
        </section>
      )}

      {mode === 'memory' && current && (
        <section className="card">
          <h2>
            Đã thuộc chắc: {memoryDone}/{questions.length}
          </h2>
          <div className="progress-wrap">
            <div className="progress-track">
              <div className="progress-fill" style={{ width: `${memoryProgressPercent}%` }} />
            </div>
            <span className="progress-label">{Math.round(memoryProgressPercent)}%</span>
          </div>
          <div className="card-nav-shell">
            <button className="nav-arrow" onClick={goPrevQuestion}>
              ←
            </button>
            <div className="card-nav-content">
              <p>{current.text}</p>
              <ul>
                {current.options.map((opt) => (
                  <li key={opt.key}>
                    <b>{opt.key}.</b> {opt.text}
                  </li>
                ))}
              </ul>
            </div>
            <button className="nav-arrow" onClick={goNextQuestion}>
              →
            </button>
          </div>
          <div className="actions">
            <button
              onClick={() =>
                setMemoryPoint((prev) => ({
                  ...prev,
                  [current.id]: 0,
                }))
              }
            >
              Quên rồi
            </button>
            <button
              onClick={() =>
                setMemoryPoint((prev) => ({
                  ...prev,
                  [current.id]: Math.min(2, (prev[current.id] ?? 0) + 1),
                }))
              }
            >
              Nhớ tốt
            </button>
          </div>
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
              <div className="progress-wrap">
                <div className="progress-track">
                  <div className="progress-fill" style={{ width: `${testProgressPercent}%` }} />
                </div>
                <span className="progress-label">{Math.round(testProgressPercent)}%</span>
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
              <div className="card-nav-shell">
                <button className="nav-arrow" onClick={goPrevQuestion}>
                  ←
                </button>
                <div className="card-nav-content">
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
                </div>
                <button className="nav-arrow" onClick={goNextQuestion}>
                  →
                </button>
              </div>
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
