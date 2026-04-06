/// <reference lib="webworker" />
import { parseQuestions } from '../utils/questionParser'

self.onmessage = (event: MessageEvent<string>) => {
  const raw = event.data ?? ''
  const questions = parseQuestions(raw)
  self.postMessage(questions)
}

export {}
