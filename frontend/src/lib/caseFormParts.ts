import type { CaseInput, InvoiceInfoInput } from '../api/types.ts'
import type { CaseFormPart } from './casePlaces.ts'
import { buyerTypeLabels } from './invoiceInfo.ts'
import { permitStages } from './permitStages.ts'
import { formatPlanDay } from './plannedDates.ts'
import { weekdayLabels } from './workCalendar.ts'

const parts: CaseFormPart[] = ['dates', 'permit', 'site', 'invoice', 'warranty', 'lifecycle']

export function askedFormPart(hash: string): CaseFormPart | undefined {
  return parts.find((part) => hash === `#case-${part}`)
}

export function datesNow({ startOn, finishOn }: Pick<CaseInput, 'startOn' | 'finishOn'>): string {
  return [startOn && `${formatPlanDay(startOn)} 開工`, finishOn && `${formatPlanDay(finishOn)} 完工`].filter(Boolean).join('・') || '還沒填'
}

export function permitNow({ needsPermit, permitStage }: Pick<CaseInput, 'needsPermit' | 'permitStage'>): string {
  return needsPermit ? (permitStages.find(({ key }) => key === permitStage) ?? permitStages[0]).label : '不需要'
}

export function siteNow({ offWeekdays, workHours, siteRules }: Pick<CaseInput, 'offWeekdays' | 'workHours' | 'siteRules'>): string {
  const off = offWeekdays.length > 0 ? `週${offWeekdays.map((day) => weekdayLabels[day]).join('、')}不施工` : '每天可施工'
  return [off, workHours.trim(), !siteRules.trim() && '須知還沒寫'].filter(Boolean).join('・')
}

export function invoiceNow({ buyerType, buyerName }: InvoiceInfoInput): string {
  return [buyerTypeLabels[buyerType], buyerType && buyerName.trim()].filter(Boolean).join('・')
}

export function warrantyNow({ warrantyStart }: Pick<CaseInput, 'warrantyStart'>, months: string, itemCount: number): string {
  return [`${months.trim() || '？'} 個月`, warrantyStart ? `${formatPlanDay(warrantyStart)} 起` : '驗收日起', itemCount > 0 && `另列 ${itemCount} 項`].filter(Boolean).join('・')
}
