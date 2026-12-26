import type { MessageStyle, MessageVoice, MessageWords } from '../api/types.ts'
import type { MessageKind } from './myWords.ts'

const plainVoice: MessageVoice = { hello: '', title: '', you: '', opening: '', closing: '' }
const generalWords: MessageWords = { own: false, opening: '', closing: '' }

export const noStyle: MessageStyle = {
  client: plainVoice,
  crew: plainVoice,
  kinds: {
    quote: generalWords,
    changeOrder: generalWords,
    selection: generalWords,
    payment: generalWords,
    paymentReminder: generalWords,
    waiting: generalWords,
    visit: generalWords,
    visitChange: generalWords,
  },
}

export type Audience = 'client' | 'crew'

export const maxOpening = 40
export const maxClosing = 60

const link = /https?:|www\.|line\.me|\.(com|tw|net|org|app)\b/i
const amount = /(nt)?[$＄]\s*[0-9０-９]|[0-9０-９][0-9０-９,，.]*\s*(元|塊|萬)/i

export function wordsProblem(text: string, longest: number): string {
  if (Array.from(text.trim()).length > longest) {
    return `最多 ${longest} 個字`
  }
  if (link.test(text)) {
    return '不用放連結，每則訊息會自己附上'
  }
  return amount.test(text) ? '不要寫金額，每則訊息會自己帶入' : ''
}

export function styleProblems(style: MessageStyle): string[] {
  const words = [style.client, style.crew, ...Object.values(style.kinds).filter(({ own }) => own)]
  return words.flatMap(({ opening, closing }) => [wordsProblem(opening, maxOpening), wordsProblem(closing, maxClosing)]).filter(Boolean)
}

export function isPlain(style: MessageStyle | undefined): boolean {
  return !style || JSON.stringify(trimmed(style)) === JSON.stringify(noStyle)
}

function trimmedWords<T extends { opening: string; closing: string }>(words: T): T {
  return { ...words, opening: words.opening.trim(), closing: words.closing.trim() }
}

export function trimmed({ client, crew, kinds }: MessageStyle): MessageStyle {
  const kept = Object.keys(noStyle.kinds) as MessageKind[]
  const wordsOf = (kind: MessageKind) => (kinds[kind]?.own ? trimmedWords(kinds[kind]) : generalWords)
  return { client: trimmedWords(client), crew: trimmedWords(crew), kinds: Object.fromEntries(kept.map((kind) => [kind, wordsOf(kind)])) as MessageStyle['kinds'] }
}
