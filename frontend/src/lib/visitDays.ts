import { addDays } from './dateText.ts'

export type DayChoice = { label: string; value: string }

const weekdayNames = ['週日', '週一', '週二', '週三', '週四', '週五', '週六']
const saturday = 6

function weekdayOf(day: string): number {
  return new Date(`${day}T00:00:00Z`).getUTCDay()
}

export function weekdayText(day: string): string {
  return weekdayNames[weekdayOf(day)] ?? ''
}

export function visitDayChoices(today: string): DayChoice[] {
  const nextSaturday = addDays(today, saturday - weekdayOf(today))
  const isSunday = weekdayOf(today) === 0
  const choices = [
    { label: '今天', value: today },
    { label: '明天', value: addDays(today, 1) },
    ...(isSunday ? [] : [{ label: '這週六', value: nextSaturday }]),
    { label: '下週六', value: isSunday ? nextSaturday : addDays(nextSaturday, 7) },
  ]
  return choices.filter(({ value }, index) => choices.findIndex((other) => other.value === value) === index)
}
