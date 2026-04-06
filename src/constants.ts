export const APP_TITLE = 'PMG201c - FTES FlashCard - KhoaNA'
export const DATA_FILE_PATH = '/PMG201c.txt'
export const TEST_QUESTION_COUNT = 50
export const MIN_OPTIONS_PER_QUESTION = 2
export const MAX_OPTIONS_PER_QUESTION = 6
export const PROGRESS_COOKIE_KEY = 'pmg201c_progress'
export const PROGRESS_COOKIE_DAYS = 30
export const LEARNING_PART_COUNT = 5
export const QUICK_TARGET_STREAK = 2
export const MEMORY_TARGET_STREAK = 3
export const MEMORY_SPACING_STEPS = [3, 5, 10] as const

export const UI_TEXT = {
  loading: 'Đang tải và xử lý câu hỏi...',
  loadError: 'Không thể đọc dữ liệu câu hỏi. Hãy kiểm tra file public/PMG201c.txt.',
  noQuestions: 'Chưa trích xuất được câu hỏi hợp lệ từ PMG201c.txt.',
  flashcard: 'Flashcard',
  quickStudy: 'Học nhanh',
  memoryStudy: 'Học ghi nhớ',
  test: 'Kiểm tra 50 câu',
}
