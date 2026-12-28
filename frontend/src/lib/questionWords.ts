export type QuestionWords = { heading: string; hint: string; missing: string; example: string }

export const beforeSigning: QuestionWords = {
  heading: '簽名前想問的',
  hint: '看完有疑問可以先問，設計師的回覆會顯示在這個連結。',
  missing: '請寫下想問的問題',
  example: '例如：付款可以分四期嗎？',
}

export const aboutList: QuestionWords = {
  heading: '只是想問',
  hint: '有疑問直接問就好，這份清單不會退回去，也不影響您確認。設計師的回覆會顯示在這個連結。',
  missing: '請寫下想問的問題',
  example: '例如：為什麼這樣排？有沒有別的選擇？',
}
