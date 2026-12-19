import type { StopDay, StopDays, StopReason } from '../api/types.ts'

export const stopReasonChoices: { reason: StopReason; label: string }[] = [
  { reason: 'weather', label: '天候（下雨／颱風）' },
  { reason: 'client_change', label: '業主變更' },
  { reason: 'material', label: '缺料或等料' },
  { reason: 'other', label: '其他' },
]

const shortLabels: Record<StopReason, string> = {
  weather: '天候',
  client_change: '業主變更',
  material: '缺料',
  other: '其他',
}

export function isStopReason(value: unknown): value is StopReason {
  return stopReasonChoices.some((choice) => choice.reason === value)
}

export function stopReasonLabel(reason: StopReason): string {
  return shortLabels[reason]
}

export function stopCountsText(days: StopDay[]): string {
  return stopReasonChoices
    .map(({ reason }) => ({ reason, count: days.filter((day) => day.reason === reason).length }))
    .filter(({ count }) => count > 0)
    .map(({ reason, count }) => `${shortLabels[reason]} ${count}`)
    .join('、')
}

export function stopSummary(days: StopDay[]): string {
  if (days.length === 0) {
    return ''
  }
  return `停工 ${days.length} 天：${stopCountsText(days)}`
}

export function stopDaysSinceLastChange({ days, lastChangeOn }: StopDays): StopDay[] {
  return lastChangeOn ? days.filter((day) => day.date > lastChangeOn) : days
}

export function finishChangeSuggestion(stops: StopDays): string {
  const days = stopDaysSinceLastChange(stops)
  if (days.length === 0) {
    return ''
  }
  return `停工 ${days.length} 天（${stopCountsText(days)}）`
}
