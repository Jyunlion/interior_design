import type { ShareCrewLabor, ShareCrewLaborDay } from '../api/types.ts'
import { formatMoney, parseMoney } from './format.ts'
import { monthDay } from './moneyLineState.ts'
import { countedPay, directText, payBalance } from './payBalance.ts'
import { addDays } from './schedule.ts'

export const maxLaborWorkers = 20
export const maxDayRate = 100_000
export const laborReportDays = 7
export const maxLaborNote = 100

export type LaborTotals = { days: number; workerDays: number; payable: number }

export function laborTotals(dayRate: number, days: ShareCrewLaborDay[]): LaborTotals {
  const workerDays = days.reduce((sum, day) => sum + day.workers, 0)
  return { days: days.length, workerDays, payable: workerDays * dayRate }
}

export function laborPayDue(dayRate: number, days: ShareCrewLaborDay[], claimed: number): { workerDays: number; payable: number; due: number } {
  const { workerDays, payable } = laborTotals(dayRate, days)
  return { workerDays, payable, due: payBalance(payable, claimed).left }
}

export function crewLaborLine(labor: ShareCrewLabor): string {
  const totals = laborTotals(labor.dayRate, labor.days)
  const rest = payBalance(totals.payable, countedPay(labor)).left
  return [`已出工 ${totals.workerDays} 工`, `應計 ${formatMoney(totals.payable)}`, `已請 ${formatMoney(labor.claimed)}`, directText(labor.direct), `還可請 ${formatMoney(rest)}`].filter(Boolean).join('、')
}

export function claimOverLabor(labor: ShareCrewLabor | null | undefined, amount: number | null): string {
  if (!labor || amount === null) {
    return ''
  }
  const rest = laborPayDue(labor.dayRate, labor.days, countedPay(labor)).due
  return amount > rest ? `這筆比出工應計還可請的 ${formatMoney(rest)} 多，確定的話照樣送出，設計師會再跟您核對。` : ''
}

export function designerLaborLine(dayRate: number, days: ShareCrewLaborDay[], claimed: number, direct = 0): { text: string; over: boolean } {
  const totals = laborTotals(dayRate, days)
  const { over } = payBalance(totals.payable, countedPay({ claimed, direct }))
  const parts = [`點工 每工 ${formatMoney(dayRate)}`, `出工 ${totals.days} 天・共 ${totals.workerDays} 工`, `應付 ${formatMoney(totals.payable)}`, `師傅已請 ${formatMoney(claimed)}`]
  if (direct > 0) {
    parts.push(`另外記 ${formatMoney(direct)}`)
  }
  if (over > 0) {
    parts.push(`超過 ${formatMoney(over)}`)
  }
  return { text: parts.join('・'), over: over > 0 }
}

export function laborReportDates(today: string, startsOn: string): string[] {
  return Array.from({ length: laborReportDays + 1 }, (_, index) => addDays(today, -index)).filter((day) => day >= startsOn)
}

export function laborDayLabel(workOn: string, today: string): string {
  if (workOn === today) {
    return '今天'
  }
  if (workOn === addDays(today, -1)) {
    return '昨天'
  }
  return monthDay(workOn)
}

export function parseWorkers(text: string): number | null {
  const value = Number(text.trim())
  return Number.isInteger(value) && value >= 1 && value <= maxLaborWorkers ? value : null
}

export function parseDayRate(text: string): number | null {
  const amount = parseMoney(text)
  return amount !== null && amount > 0 && amount <= maxDayRate ? amount : null
}
