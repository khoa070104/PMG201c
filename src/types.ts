export type StudyMode = 'flashcard' | 'quick' | 'memory' | 'test'

export interface QuestionOption {
  key: string
  text: string
}

export interface QuestionItem {
  id: number
  text: string
  options: QuestionOption[]
  answerKey?: string
  answerText?: string
}
