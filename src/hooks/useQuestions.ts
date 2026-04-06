import { useEffect, useMemo, useState } from 'react'
import { DATA_FILE_PATH } from '../constants'
import type { QuestionItem } from '../types'

export function useQuestions() {
  const [questions, setQuestions] = useState<QuestionItem[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    let disposed = false
    const worker = new Worker(new URL('../workers/questionWorker.ts', import.meta.url), {
      type: 'module',
    })

    const load = async () => {
      try {
        const response = await fetch(DATA_FILE_PATH)
        if (!response.ok) throw new Error(`HTTP ${response.status}`)
        const raw = await response.text()

        worker.onmessage = (event: MessageEvent<QuestionItem[]>) => {
          if (disposed) return
          setQuestions(event.data)
          setLoading(false)
        }
        worker.postMessage(raw)
      } catch {
        if (!disposed) {
          setError('LOAD_ERROR')
          setLoading(false)
        }
      }
    }

    load()
    return () => {
      disposed = true
      worker.terminate()
    }
  }, [])

  return useMemo(() => ({ questions, loading, error }), [error, loading, questions])
}
