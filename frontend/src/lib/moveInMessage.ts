import type { CaseMoveInArrangement, CaseMoveInItem } from '../api/types.ts'
import { formatDay, monthDay } from './dateText.ts'
import { canBookNow, moveInDay } from './moveIn.ts'
import { type MessageCase, toCaseClient } from './myWords.ts'

function dayInLine(item: CaseMoveInItem, today: string): string {
  if (!item.on) {
    return '日期還沒定，排好再跟您說'
  }
  if (item.on <= today && item.unconfirmed) {
    return '等我確認做完再跟您說'
  }
  return item.arranged && item.on > today ? `${moveInDay(item, today)}，我會安排` : moveInDay(item, today)
}

function line(item: CaseMoveInItem, today: string): string {
  const moved = item.was && item.on && item.was !== item.on && item.on > today ? `（原本說 ${monthDay(item.was)}）` : ''
  const booking = item.bookBy ? `，${canBookNow(item, today) ? '現在可以先約' : `請在 ${formatDay(item.bookBy)}前先約好`}` : ''
  return `・${item.name}：${dayInLine(item, today)}${moved}${booking}`
}

export function moveInMessage(caseData: MessageCase, items: CaseMoveInItem[], today: string, arrangements: CaseMoveInArrangement[] = []): string {
  const listed = items.filter(({ hidden }) => !hidden)
  return toCaseClient(caseData, [`「${caseData.name}」搬進來之前，這些事大約什麼時候可以做：`, ...listed.map((item) => line(item, today)), ...(arrangements.some(({ hidden, doneOn }) => !hidden && !doneOn) ? ['瓦斯、網路這些要您自己先辦的，也列在同一個連結裡，附建議最晚哪天辦，辦好可以打勾。'] : []), '日期是照目前的排程估的，有變動會更新在這裡：'].join('\n'))
}
