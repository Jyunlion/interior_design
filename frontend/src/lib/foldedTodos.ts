import type { ClientTodoEntry } from './clientTodoList.ts'
import { formatDay } from './schedule.ts'

export function foldedText(entries: ClientTodoEntry[], folded: Set<string>, today: string): string {
  const dates = entries.filter((entry) => folded.has(entry.key) && entry.date).map((entry) => entry.date).sort()
  if (dates.length === 0) {
    return `還有 ${folded.size} 件`
  }
  const passed = dates.filter((date) => date < today).length
  const next = dates.find((date) => date >= today)
  const when = [passed > 0 && `${passed} 件日期已過`, next && `最近 ${formatDay(next)}`].filter(Boolean).join('，')
  return `還有 ${folded.size} 件，${dates.length} 件有期限：${when}`
}
