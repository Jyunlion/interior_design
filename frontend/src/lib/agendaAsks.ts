import type { AgendaLine, MeetingAgenda } from '../api/types.ts'
import { agendaWhen } from './meetingAgenda.ts'
import { shareUrl } from './share.ts'
import type { MessageCase } from './myWords.ts'
import { toCaseClient } from './myWords.ts'
import { clientRequestSourceName } from './clientRequestNames.ts'

export type AgendaAsk = { text: string; link: string }

function askOf(line: AgendaLine): { lead: string; name: string } {
  const seen = Boolean(line.token)
  switch (line.kind) {
    case 'selections': {
      const name = line.title.replace(/的價差$/, '').replace(' ', '的')
      if (line.gap?.kind === 'selection_price') {
        return { lead: '選好的建材，跟您說明加減的價錢', name }
      }
      if (line.gap?.kind === 'selection_options') {
        return { lead: '您都不喜歡的那幾樣，看看新的選項', name }
      }
      return { lead: seen ? '請先看看照片，想一下喜歡哪一款' : '一起看樣品，挑喜歡的款式', name }
    }
    case 'needs':
      return { lead: `${seen ? '請先看看' : '一起看'}需求清單，有沒有漏掉的`, name: '' }
    case 'outlets':
      return { lead: `${seen ? '請先想想' : '一起看'}插座和開關夠不夠用、位置順不順手`, name: '' }
    case 'lights':
      return { lead: `${seen ? '請先想想' : '一起看'}每個空間的燈夠不夠亮、喜歡黃光還是白光`, name: '' }
    case 'doors':
      return { lead: `${seen ? '請先想想' : '一起看'}每樘門往哪邊開才順手、材質和鎖喜歡哪一種`, name: '' }
    case 'aircons':
      return { lead: `${seen ? '請先想想' : '一起看'}每台冷氣裝在哪裡才不會直吹、室外機放哪裡`, name: '' }
    case 'cabinets':
      return { lead: `${seen ? '請先想想' : '一起看'}櫃子要收哪些東西、夠不夠放`, name: '' }
    case 'sizes':
      return { lead: '請先量好家電家具的尺寸', name: line.gap?.names?.join('、') ?? '' }
    case 'quote':
      return { lead: '看報價單，有疑問的可以先記下來', name: '' }
    case 'change_orders':
      return { lead: '確認要變更的內容', name: line.title }
    case 'proposal':
      return { lead: seen ? '請先看看設計提案，想想喜歡哪一個' : '一起看設計提案', name: line.title }
    case 'drawings':
      return { lead: '看圖面，想改的地方可以先記下來', name: line.title.replace(/^圖面 /, '') }
    case 'design_agreement':
      return { lead: '看設計委託單，有疑問的可以先記下來', name: '' }
    case 'need':
      return { lead: '您提過的需求，要怎麼安排', name: line.title.replace(' ', '') }
    case 'request': {
      const source = line.source ? clientRequestSourceName({ sourceKind: line.source }) : ''
      return source ? { lead: `您問的${source}問題`, name: line.title.replace(`${source}：`, '') } : { lead: '您想調整的地方', name: line.title }
    }
    default:
      return { lead: line.title, name: '' }
  }
}

export function agendaAsks(lines: AgendaLine[]): AgendaAsk[] {
  const asks = new Map<string, { names: string[]; link: string }>()
  for (const line of lines) {
    const { lead, name } = askOf(line)
    const link = line.token ? shareUrl(line.token) : ''
    const key = `${lead}\n${link}`
    const names = asks.get(key)?.names ?? []
    asks.set(key, { names: name ? [...names, name] : names, link })
  }
  return [...asks].map(([key, { names, link }]) => ({ text: [key.slice(0, key.indexOf('\n')), names.join('、')].filter(Boolean).join('：'), link }))
}

export function agendaMessage(caseData: MessageCase, next: MeetingAgenda['next'], asks: AgendaAsk[], today: string): string {
  const when = next ? `${agendaWhen(next, today)} 見面` : '這次見面'
  return toCaseClient(caseData, [
    `「${caseData.name}」${when}想跟您談這幾件事：`,
    ...asks.flatMap(({ text, link }, index) => [`${index + 1}. ${text}`, ...(link ? [link] : [])]),
    '您有別的想談，直接回我就好。',
  ].join('\n'))
}
