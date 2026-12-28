import type { MoveInItem } from '../api/types.ts'
import { addDays, formatDay, monthDay } from './dateText.ts'

export const moveInSection = 'move-in-title'
export const moveInTitle = '哪天可以搬進來'

export function moveInDay({ on, arranged, unconfirmed }: MoveInItem, today: string): string {
  if (!on) {
    return '日期還沒定'
  }
  if (on <= today) {
    return unconfirmed ? '等設計師確認' : '現在可以了'
  }
  return arranged ? `大約 ${formatDay(on)}` : `大約 ${formatDay(on)}之後`
}

export function moveInChange({ on, was, unconfirmed }: MoveInItem, today: string): string {
  if (!was || was === on || (on && on <= today && !unconfirmed)) {
    return ''
  }
  if (!on) {
    return `原本說大約 ${monthDay(was)}，現在要重新排`
  }
  return on > was ? `晚了一點，原本說 ${monthDay(was)}` : `提早了，原本說 ${monthDay(was)}`
}

export function moveInBasis({ on, after, byFinish, arranged }: MoveInItem, today: string): string {
  if (!on) {
    return ''
  }
  if (byFinish) {
    return `預計 ${formatDay(addDays(on, -1))}完工。`
  }
  if (arranged) {
    return '設計師會安排。'
  }
  return after && after.endsOn >= today ? `${after.trade}排到 ${formatDay(after.endsOn)}。` : ''
}

export function moveInReason(item: MoveInItem, today: string): string {
  return `${moveInBasis(item, today)}${item.why ?? ''}`
}

export function moveInEarlier({ earlier = [] }: MoveInItem): string {
  return earlier.map(({ name, by }) => `「${name}」不用等，${formatDay(by)}前先送到工地。`).join('')
}

export function canBookNow({ bookBy }: MoveInItem, today: string): boolean {
  return Boolean(bookBy && bookBy <= today)
}

export function moveInBooking(item: MoveInItem, today: string): string {
  if (!item.bookBy) {
    return ''
  }
  return canBookNow(item, today) ? '現在就可以先約' : `${formatDay(item.bookBy)}前先約好`
}

function bookables(items: MoveInItem[], today: string): string {
  return items
    .filter((item) => canBookNow(item, today))
    .map(({ name }) => name)
    .join('、')
}

export function moveInSummary(items: MoveInItem[], today: string): string {
  const last = items.find(({ key }) => key === 'moving') ?? items.filter(({ on }) => on).at(-1)
  const day = last ? moveInDay(last, today) : '日期還沒定'
  const change = last && moveInChange(last, today)
  const booking = bookables(items, today)
  return [day, change || (booking && `可以先約${booking}了`)].filter(Boolean).join('，')
}
