import type { StudioCost, StudioCostDue, StudioCostInput } from '../api/types.ts'
import { monthDay } from './dateText.ts'
import { formatNearDate, moneyExample, parseMoney } from './format.ts'

export const studioCostsPath = '/money/studio-costs'

export const studioCostAnchor = 'studio-cost'

export function studioCostPath(id: number): string {
  return `${studioCostsPath}#${studioCostAnchor}-${id}`
}

export type StudioCostDraft = { name: string; amount: string; day: string; everyMonths: number; fromMonth: string; lastMonth: string }

export type StudioCostField = 'name' | 'amount' | 'day' | 'fromMonth' | 'lastMonth'

export const costIntervals = [
  { months: 1, label: '每月' },
  { months: 2, label: '兩個月' },
  { months: 3, label: '三個月' },
  { months: 12, label: '每年' },
]

export const commonCosts = [
  { name: '房租', everyMonths: 1 },
  { name: '助理薪水', everyMonths: 1 },
  { name: '勞健保', everyMonths: 1 },
  { name: '軟體訂閱', everyMonths: 1 },
  { name: '記帳費', everyMonths: 1 },
  { name: '網路電話', everyMonths: 1 },
  { name: '水電費', everyMonths: 2 },
]

export function commonCostsLeft(costs: Pick<StudioCost, 'name'>[]) {
  return commonCosts.filter(({ name }) => !costs.some((cost) => cost.name.includes(name)))
}

export function isOnce({ everyMonths }: Pick<StudioCostInput, 'everyMonths'>): boolean {
  return everyMonths === 0
}

export function hasEnded({ lastMonth }: Pick<StudioCost, 'lastMonth'>, today: string): boolean {
  return lastMonth !== '' && lastMonth < today.slice(0, 7)
}

export function newCostDraft(today: string, suggested: { name: string; everyMonths: number } = { name: '', everyMonths: 1 }): StudioCostDraft {
  return { ...suggested, amount: '', day: '', fromMonth: today.slice(0, 7), lastMonth: '' }
}

export function newOnceDraft(today: string): StudioCostDraft {
  return { name: '', amount: '', day: today.slice(8), everyMonths: 0, fromMonth: today.slice(0, 7), lastMonth: '' }
}

export function costDraft(cost: StudioCost): StudioCostDraft {
  return {
    name: cost.name,
    amount: String(cost.amount),
    day: String(cost.day).padStart(isOnce(cost) ? 2 : 1, '0'),
    everyMonths: cost.everyMonths,
    fromMonth: cost.editFrom,
    lastMonth: cost.lastMonth,
  }
}

const month = /^\d{4}-(0[1-9]|1[0-2])$/

type Parsed = { input: StudioCostInput } | { field: StudioCostField; error: string }

export function parseCostDraft(draft: StudioCostDraft, earliest: string): Parsed {
  const amount = draft.amount.trim() === '' ? null : parseMoney(draft.amount)
  if (draft.name.trim() === '') {
    return { field: 'name', error: '請填名稱，例如房租' }
  }
  if (amount === null) {
    return { field: 'amount', error: moneyExample }
  }
  if (amount <= 0) {
    return { field: 'amount', error: '金額要大於 0' }
  }
  if (!draft.day) {
    return { field: 'day', error: draft.everyMonths === 0 ? '請選日期' : '請選幾號付' }
  }
  if (!month.test(draft.fromMonth)) {
    return { field: 'fromMonth', error: '請選月份' }
  }
  if (draft.fromMonth < earliest) {
    return { field: 'fromMonth', error: '過去的月份不能改，請選這個月或以後' }
  }
  if (draft.lastMonth !== '' && !month.test(draft.lastMonth)) {
    return { field: 'lastMonth', error: '請選月份，或清空' }
  }
  if (draft.lastMonth !== '' && draft.lastMonth < draft.fromMonth) {
    return { field: 'lastMonth', error: '不能比開始的月份早；不再付了，就按「刪除」' }
  }
  return { input: { ...draft, name: draft.name.trim(), amount, day: Number(draft.day) } }
}

function yearMonth(value: string): string {
  return `${value.slice(0, 4)} 年 ${Number(value.slice(5, 7))} 月`
}

export function costSchedule({ everyMonths, day, fromMonth }: StudioCost): string {
  const on = `${day} 日`
  if (everyMonths === 12) {
    return `每年 ${Number(fromMonth.slice(5, 7))} 月 ${on}`
  }
  return everyMonths === 1 ? `每月 ${on}` : `每 ${everyMonths} 個月，${on}`
}

export function costWhen(cost: StudioCost, today: string): string {
  if (isOnce(cost)) {
    return formatNearDate(cost.months[0].on)
  }
  if (hasEnded(cost, today)) {
    return `${costSchedule(cost)}・付到 ${yearMonth(cost.lastMonth)}，已結束`
  }
  const next = cost.months.find(({ on }) => on > today)
  const starts = cost.keepsPast && cost.fromMonth > today.slice(0, 7) ? `${Number(cost.fromMonth.slice(5, 7))} 月起` : ''
  return [starts + costSchedule(cost), next && `下次 ${formatNearDate(next.on)}`, cost.lastMonth && `付到 ${yearMonth(cost.lastMonth)}`].filter(Boolean).join('・')
}

export function removalConsequence(cost: StudioCost): string {
  return cost.keepsPast ? '之後不再扣；已經扣過的月份照舊留在現金流和月報。' : '現金流和月報都不再算這筆。'
}

export function costNames(names: string[]): string {
  return names.length > 2 ? `${names.slice(0, 2).join('、')}等 ${names.length} 筆` : names.join('、')
}

export function monthStory({ on, amount, usualAmount }: StudioCostDue, today: string): string {
  const day = monthDay(on)
  if (amount === 0) {
    return on > today ? `${day} 不付` : `${day} 沒付`
  }
  return amount === usualAmount ? day : `${day}，這次金額不同`
}
