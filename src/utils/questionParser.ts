import {
  MAX_OPTIONS_PER_QUESTION,
  MIN_OPTIONS_PER_QUESTION,
} from '../constants'
import type { QuestionItem, QuestionOption } from '../types'

const NOISE_LINE = /^[\W_]+$/
const QUESTION_LINE = /^(\d+)\.\s*(.+)$/
const OPTION_LINE = /^([A-H])[.)]\s*(.+)$/i
const ANSWER_LINE = /^(?:ANSWER|ANS)\s*:\s*([A-H])(?:[.)]\s*(.*))?$/i
const ANSWER_KEY_ONLY_LINE = /^([A-H])$/i

function sanitizeLine(line: string): string {
  return line.replace(/[^\x20-\x7E]/g, ' ').replace(/\s+/g, ' ').trim()
}

function isPageNoiseLine(line: string): boolean {
  return (
    /^-+\s*\d+\s+of\s+\d+\s*-+$/i.test(line) ||
    /^\d+\s*\/\s*\d+$/.test(line) ||
    /^PMG201c$/i.test(line) ||
    /quizlet\.com/i.test(line)
  )
}

function toQuestion(
  id: number,
  questionText: string,
  options: QuestionOption[],
  answerKey: string,
  answerText: string,
): QuestionItem | null {
  const text = questionText.trim()
  if (!text || options.length < MIN_OPTIONS_PER_QUESTION) return null

  const cleanedOptions = options.map((option) => {
    if (!answerKey || option.key === answerKey) return option
    const trailingAnswerSuffix = new RegExp(`\\s+${answerKey}$`, 'i')
    return {
      ...option,
      // Loại ký tự đáp án bị OCR dính vào cuối option.
      text: option.text.replace(trailingAnswerSuffix, '').trim(),
    }
  })

  return {
    id,
    text,
    options: cleanedOptions.slice(0, MAX_OPTIONS_PER_QUESTION),
    answerKey: answerKey || undefined,
    answerText: answerText || undefined,
  }
}

export function parseQuestions(raw: string): QuestionItem[] {
  const lines = raw.split(/\r?\n/).map(sanitizeLine).filter(Boolean)
  const questions: QuestionItem[] = []

  let questionText = ''
  let options: QuestionOption[] = []
  let currentOptionIndex = -1
  let answerKey = ''
  let answerText = ''
  let readingAnswer = false

  const flush = () => {
    const next = toQuestion(questions.length + 1, questionText, options, answerKey, answerText)
    if (next) questions.push(next)
    questionText = ''
    options = []
    currentOptionIndex = -1
    answerKey = ''
    answerText = ''
    readingAnswer = false
  }

  for (const line of lines) {
    if (isPageNoiseLine(line)) continue

    const questionMatch = line.match(QUESTION_LINE)
    const optionMatch = line.match(OPTION_LINE)
    const answerMatch = line.match(ANSWER_LINE)
    const answerKeyOnlyMatch = line.match(ANSWER_KEY_ONLY_LINE)

    if (questionMatch) {
      if (questionText || options.length > 0) flush()
      questionText = questionMatch[2].trim()
      currentOptionIndex = -1
      readingAnswer = false
      continue
    }

    if (answerMatch) {
      answerKey = answerMatch[1].toUpperCase()
      answerText = answerMatch[2]?.trim() ?? ''
      readingAnswer = true
      currentOptionIndex = -1
      continue
    }

    if (answerKeyOnlyMatch && options.length >= MIN_OPTIONS_PER_QUESTION) {
      answerKey = answerKeyOnlyMatch[1].toUpperCase()
      const matchedOption = options.find((option) => option.key === answerKey)
      answerText = matchedOption?.text ?? ''
      readingAnswer = true
      currentOptionIndex = -1
      continue
    }

    if (optionMatch) {
      const key = optionMatch[1].toUpperCase()
      const text = optionMatch[2].trim()
      const optionExists = options.some((option) => option.key === key)

      if (optionExists && options.length >= MIN_OPTIONS_PER_QUESTION && !answerKey) {
        answerKey = key
        answerText = text
        readingAnswer = true
        currentOptionIndex = -1
      } else {
        options.push({ key, text })
        currentOptionIndex = options.length - 1
        readingAnswer = false
      }
      continue
    }

    if (!questionText) {
      if (!NOISE_LINE.test(line)) questionText = line
      continue
    }

    if (readingAnswer && answerKey) {
      answerText = `${answerText} ${line}`.trim()
      continue
    }

    // Gắn các dòng xuống dòng vào option gần nhất hoặc nội dung câu hỏi.
    if (currentOptionIndex >= 0 && options.length > 0) {
      options[currentOptionIndex].text = `${options[currentOptionIndex].text} ${line}`.trim()
    } else {
      questionText = `${questionText} ${line}`.trim()
    }
  }

  flush()
  return questions
}
