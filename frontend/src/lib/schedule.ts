import type { CoverHold, CrewAssignment, CrewDrawingNames, CrewMessageItem, CrewSelectionCount, NextTradeNotice, OffDay } from '../api/types.ts'
import { coverHoldLine } from './coverHolds.ts'
import { crewDrawingLine, mentionsDrawings } from './crewDrawings.ts'
import { crewSelectionLine } from './crewSelections.ts'
import { crewWorkLine } from './crewWork.ts'
import { payMessageLine } from './crewPay.ts'
import { monthDay, taipeiDay } from './dateText.ts'
import { todayInTaipei } from './format.ts'
import { crewGreeting } from './greeting.ts'
import { tradeHeading } from './items.ts'
import { owedPhotoItems } from './photoLists.ts'
import { crewStandardsLine } from './workStandards.ts'
import { offDaysText } from './workCalendar.ts'

const weekdays = ['日', '一', '二', '三', '四', '五', '六']

export function formatDay(isoDate: string): string {
  const [year, month, day] = isoDate.split('-').map(Number)
  const weekday = weekdays[new Date(Date.UTC(year, month - 1, day)).getUTCDay()]
  return `${month}/${day}（${weekday}）`
}

export function formatDayRange(startsOn: string, endsOn: string): string {
  return startsOn === endsOn ? formatDay(startsOn) : `${formatDay(startsOn)}～${formatDay(endsOn)}`
}

export function addDays(isoDate: string, days: number): string {
  const [year, month, day] = isoDate.split('-').map(Number)
  return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10)
}

export function namedDay(isoDate: string, today: string): string {
  if (isoDate === today) {
    return `今天 ${formatDay(isoDate)}`
  }
  return isoDate === addDays(today, 1) ? `明天 ${formatDay(isoDate)}` : formatDay(isoDate)
}

export function compareDue(a: string, b: string, today: string): number {
  const place = (day: string) => (day === today ? '' : day || '9999-12-31')
  return place(a).localeCompare(place(b))
}

export function crewMessage(assignment: CrewAssignment, link?: string, work: CrewMessageItem[] = [], withPay = false, selections?: CrewSelectionCount, drawings: CrewDrawingNames = {}): string {
  const greeting = crewGreeting(assignment.crewName, '師傅您好')
  const lines = [
    `${greeting}，「${assignment.caseName}」${tradeHeading(assignment.trade)}，麻煩 ${formatDayRange(assignment.startsOn, assignment.endsOn)} 進場。`,
  ]
  if (assignment.caseAddress) {
    lines.push(`地址：${assignment.caseAddress}`)
  }
  const holdLine = coverHoldLine(assignment.coverHolds)
  if (holdLine) {
    lines.push(holdLine)
  }
  lines.push(...workCalendarLines(assignment, todayInTaipei()))
  const workLine = crewWorkLine(work)
  if (workLine) {
    lines.push(workLine)
  }
  if (assignment.siteRules) {
    lines.push(`工地須知：\n${assignment.siteRules}`)
  }
  if (assignment.note) {
    lines.push(`備註：${assignment.note}`)
  }
  const payLine = withPay ? payMessageLine(assignment, Boolean(link)) : ''
  if (payLine) {
    lines.push(payLine)
  }
  const selectionLine = crewSelectionLine(selections)
  if (link && selectionLine) {
    lines.push(selectionLine)
  }
  const drawingLine = crewDrawingLine(drawings.drawings ?? [])
  if (link && drawingLine) {
    lines.push(drawingLine)
  }
  const standardsLine = crewStandardsLine(assignment)
  if (link && standardsLine) {
    lines.push(standardsLine)
  }
  const toPhotograph = owedPhotoItems(assignment.photoItems ?? []).length
  if (link && toPhotograph > 0) {
    lines.push(`有 ${toPhotograph} 項要先拍照才能封起來，清單在連結裡。`)
  }
  if (link) {
    lines.push(`${mentionsDrawings(drawings) ? '施工圖' : '詳情'}和確認進場：${link}`)
  }
  lines.push('有問題再跟我說，謝謝！')
  return lines.join('\n')
}

export function workCalendarLines(assignment: Pick<CrewAssignment, 'workHours' | 'offDays'>, today: string): string[] {
  const lines: string[] = []
  if (assignment.workHours) {
    lines.push(`可施工時間：${assignment.workHours}`)
  }
  const upcoming = (assignment.offDays ?? []).filter((day) => day.date >= today)
  if (upcoming.length > 0) {
    lines.push(`這段期間不能施工：${offDaysText(upcoming)}`)
  }
  return lines
}

export function crewsOnDay<T extends CrewAssignment>(assignments: T[], isoDate: string): T[] {
  return assignments.filter((a) => a.startsOn <= isoDate && isoDate <= a.endsOn)
}

export function doneOnDay(assignment: CrewAssignment, isoDate: string): boolean {
  return assignment.doneAt !== null && taipeiDay(assignment.doneAt) === isoDate
}

export function offDayOf(assignment: Pick<CrewAssignment, 'offDays'>, isoDate: string): OffDay | undefined {
  return assignment.offDays?.find((day) => day.date === isoDate)
}

function finishedBefore(assignment: CrewAssignment, isoDate: string): boolean {
  return assignment.doneAt !== null && isoDate > taipeiDay(assignment.doneAt)
}

function listedOnDay(assignment: CrewAssignment, isoDate: string): boolean {
  if (finishedBefore(assignment, isoDate)) {
    return false
  }
  return doneOnDay(assignment, isoDate) || !offDayOf(assignment, isoDate)
}

export function scheduledCrewsOnDay<T extends CrewAssignment>(assignments: T[], isoDate: string): T[] {
  return crewsOnDay(assignments, isoDate).filter((a) => listedOnDay(a, isoDate))
}

export function offCasesOnDay(assignments: CrewAssignment[], isoDate: string): string {
  const cases = new Map<number, string>()
  for (const assignment of crewsOnDay(assignments, isoDate)) {
    const off = offDayOf(assignment, isoDate)
    if (off && !finishedBefore(assignment, isoDate) && !doneOnDay(assignment, isoDate) && !cases.has(assignment.caseId)) {
      cases.set(assignment.caseId, `${assignment.caseName}（${off.reason}）`)
    }
  }
  return [...cases.values()].join('、')
}

function laborWorkersOn(assignment: CrewAssignment, isoDate: string): number {
  return (assignment.laborDays ?? []).filter((day) => day.workOn === isoDate).reduce((sum, day) => sum + day.workers, 0)
}

export function crewPrefillLines(assignments: CrewAssignment[], isoDate: string): string[] {
  return crewsOnDay(assignments, isoDate)
    .filter((a) => !finishedBefore(a, isoDate) && (listedOnDay(a, isoDate) || laborWorkersOn(a, isoDate) > 0))
    .map((a) => {
      const workers = laborWorkersOn(a, isoDate)
      return workers > 0 ? `${crewLabel(a)}${workers} 人` : crewLabel(a)
    })
}

export function crewsAlreadyThere(assignments: CrewAssignment[], isoDate: string, today: string): string[] {
  const known = isoDate < today ? assignments.filter((a) => laborWorkersOn(a, isoDate) > 0 || crewReportsOn([a], isoDate).length > 0) : assignments
  return crewPrefillLines(known, isoDate)
}

export function appendLines(summary: string, lines: string[]): string {
  const existing = summary.split('\n')
  const fresh = lines.filter((line) => !existing.includes(line))
  if (fresh.length === 0) {
    return summary
  }
  const trimmed = summary.trimEnd()
  return trimmed ? `${trimmed}\n${fresh.join('\n')}` : fresh.join('\n')
}

export function crewLabel(assignment: Pick<CrewAssignment, 'trade' | 'crewName'>): string {
  return assignment.crewName ? `${assignment.trade}（${assignment.crewName}）` : assignment.trade
}

export function addTradeLine(summary: string, trade: string): string {
  const line = `${trade}：`
  if (summary.split('\n').some((existing) => existing.startsWith(line))) {
    return summary
  }
  const trimmed = summary.trimEnd()
  return trimmed ? `${trimmed}\n${line}` : line
}

export function crewReportsOn(assignments: CrewAssignment[], isoDate: string): CrewAssignment[] {
  return assignments.filter((a) => doneOnDay(a, isoDate))
}

export function addCrewReport(summary: string, report: CrewAssignment): string {
  const line = `${report.trade}：${report.doneNote.replace(/\s+/g, ' ').trim() || '完工'}`
  if (summary.split('\n').some((existing) => existing === line)) {
    return summary
  }
  const trimmed = summary.trimEnd()
  return trimmed ? `${trimmed}\n${line}` : line
}

export function crewsWithConcealedPhotos(assignments: CrewAssignment[], isoDate: string): CrewAssignment[] {
  return assignments.filter((a) => (crewsOnDay([a], isoDate).length > 0 || doneOnDay(a, isoDate)) && concealedPhotoIds(a).length > 0)
}

export function concealedPhotoIds(assignment: CrewAssignment): number[] {
  return (assignment.photoItems ?? []).flatMap((item) => item.photoIds)
}

export function concealedPhotosLine(assignment: CrewAssignment): string {
  const taken = (assignment.photoItems ?? []).filter((item) => item.photoIds.length > 0).map((item) => item.name)
  return `${assignment.trade}：封起來前已拍照（${taken.join('、')}）`
}

export function rescheduleReply(assignment: CrewAssignment, accepted: boolean, link: string): string {
  const greeting = crewGreeting(assignment.crewName, '師傅您好')
  const dates = formatDayRange(assignment.startsOn, assignment.endsOn)
  const answer = accepted ? `好，改到 ${dates}` : `抱歉這次維持原日期 ${dates}，麻煩照原訂時間進場`
  const holdLine = coverHoldLine(assignment.coverHolds)
  return `${greeting}，${answer}，請再按連結確認：${link}\n${holdLine && `${holdLine}\n`}有問題再跟我說，謝謝！`
}

export function nextTradeMessage(caseName: string, notice: NextTradeNotice, link: string, holds: CoverHold[] = [], drawings: CrewDrawingNames = {}): string {
  const greeting = crewGreeting(notice.crewName, '師傅您好')
  const holdLine = coverHoldLine(holds)
  const seeLink = `${mentionsDrawings(drawings) ? '詳情與施工圖' : '詳情'}請看連結：${link}`
  if (holdLine) {
    return `${greeting}，${caseName}的${notice.doneTrade}已完工（${monthDay(notice.doneOn)}），您的${notice.trade}排在 ${monthDay(notice.startsOn)} 進場。\n${holdLine}\n${seeLink}`
  }
  return `${greeting}，${caseName}的${notice.doneTrade}已完工（${monthDay(notice.doneOn)}），您的${notice.trade}可以照 ${monthDay(notice.startsOn)} 進場，${seeLink}`
}

export function scheduleAnchor(scheduleId: number): string {
  return `schedule-${scheduleId}`
}

export function schedulePath(caseId: number, scheduleId: number): string {
  return `/cases/${caseId}?tab=schedule#${scheduleAnchor(scheduleId)}`
}
