export type QuestionWords = { heading: string; ask: string; missing: string; example: string }

export const beforeSigning: QuestionWords = {
  heading: '簽名前想問的',
  ask: '簽名前先問設計師',
  missing: '請寫下想問的問題',
  example: '例如：付款可以分四期嗎？',
}

export function renewalQuestion(name: string): string {
  return `這份${name}過期了，請幫我更新。`
}

export const aboutList: QuestionWords = {
  heading: '只是想問',
  ask: '先問設計師，不退回清單',
  missing: '請寫下想問的問題',
  example: '例如：為什麼這樣排？有沒有別的選擇？',
}

export const askAnytime: QuestionWords = { ...aboutList, ask: '問設計師' }
