import type { SelectionDeadline, SelectionDecision } from '../api/types.ts'
import { formatDay } from './dateText.ts'
import { formatMoney, parseMoney } from './format.ts'
import { asksForLeadTime } from './selectionDecisions.ts'
import { needsAmount, ownPriceForm, priceChoices, type PriceForm } from './selectionPrice.ts'

export const pictureSpec = '如照片'

export const usualItems = ['地磚', '壁磚', '木地板', '檯面', '系統板材', '面盆', '龍頭', '馬桶', '燈具', '窗簾', '油漆色']

const shownItems = 9

const roomItems = [
  { words: ['浴', '廁', '衛'], items: ['地磚', '壁磚', '面盆', '龍頭', '馬桶'] },
  { words: ['廚'], items: ['檯面', '壁磚', '地磚', '龍頭', '系統板材'] },
  { words: ['陽台', '玄關'], items: ['地磚', '燈具', '系統板材'] },
  { words: ['廳', '臥', '房'], items: ['木地板', '油漆色', '窗簾', '燈具', '系統板材'] },
]

export function itemOffers(location: string, waiting: string[]): string[] {
  const usual = roomItems.find(({ words }) => words.some((word) => location.includes(word)))?.items ?? []
  return [...new Set([...waiting, ...usual, ...usualItems])].slice(0, Math.max(shownItems, waiting.length))
}

function priceText(price: PriceForm, theirs: boolean): string {
  const { choice, amount } = theirs ? ownPriceForm(price) : price
  const label = theirs ? '大約' : (priceChoices.find(({ key }) => key === choice)?.label ?? '')
  if (choice === 'unstated') {
    return ''
  }
  const parsed = parseMoney(amount)
  return needsAmount(choice) ? `${label} ${parsed ? formatMoney(parsed) : '還沒填金額'}` : label
}

type Folded = { spec: string; price: PriceForm; theirs: boolean; trade: string; deadline: SelectionDeadline; known: SelectionDecision | null; note: string }

export function foldedSummary({ spec, price, theirs, trade, deadline, known, note }: Folded): string {
  const day = deadline.decideBy ?? known?.by
  const decide = day ? `${formatDay(day)}前決定` : known && asksForLeadTime(known, deadline.leadDays) ? '還沒填交期' : ''
  return [spec.trim(), priceText(price, theirs), trade.trim(), decide, note.trim()].filter(Boolean).join('・')
}
