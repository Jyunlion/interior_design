import type { CrewAssignment, CrewWorkItem, NextTradeNotice } from '../api/types.ts'
import { crewWorkLine } from './crewWork.ts'
import { payTermsOf, payTermsText } from './crewPay.ts'
import { crewGreeting } from './greeting.ts'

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

export function crewMessage(assignment: CrewAssignment, link?: string, work: CrewWorkItem[] = [], withPay = false): string {
  const greeting = crewGreeting(assignment.crewName, '師傅您好')
  const lines = [
    `${greeting}，「${assignment.caseName}」${assignment.trade}工程，麻煩 ${formatDayRange(assignment.startsOn, assignment.endsOn)} 進場。`,
  ]
  if (assignment.caseAddress) {
    lines.push(`地址：${assignment.caseAddress}`)
  }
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
  const terms = payTermsOf(assignment)
  if (withPay && terms) {
    lines.push(`工錢：${payTermsText(terms)}（已講好）`)
  }
  if (link) {
    lines.push(`施工圖和確認進場：${link}`)
  }
  lines.push('有問題再跟我說，謝謝！')
  return lines.join('\n')
}

export function crewsOnDay<T extends CrewAssignment>(assignments: T[], isoDate: string): T[] {
  return assignments.filter((a) => a.startsOn <= isoDate && isoDate <= a.endsOn)
}

export function doneOnDay(assignment: CrewAssignment, isoDate: string): boolean {
  return assignment.doneAt !== null && taipeiDay(assignment.doneAt) === isoDate
}

function isSunday(isoDate: string): boolean {
  const [year, month, day] = isoDate.split('-').map(Number)
  return new Date(Date.UTC(year, month - 1, day)).getUTCDay() === 0
}

function listedOnDay(assignment: CrewAssignment, isoDate: string): boolean {
  if (assignment.doneAt !== null && isoDate > taipeiDay(assignment.doneAt)) {
    return false
  }
  if (isSunday(isoDate) && !assignment.sundayWork) {
    return isoDate === assignment.startsOn || isoDate === assignment.endsOn || doneOnDay(assignment, isoDate)
  }
  return true
}

export function scheduledCrewsOnDay<T extends CrewAssignment>(assignments: T[], isoDate: string): T[] {
  return crewsOnDay(assignments, isoDate).filter((a) => listedOnDay(a, isoDate))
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

export function taipeiDay(iso: string): string {
  return new Date(iso).toLocaleDateString('en-CA', { timeZone: 'Asia/Taipei' })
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

export function rescheduleReply(assignment: CrewAssignment, accepted: boolean, link: string): string {
  const greeting = crewGreeting(assignment.crewName, '師傅您好')
  const dates = formatDayRange(assignment.startsOn, assignment.endsOn)
  const answer = accepted ? `好，改到 ${dates}` : `抱歉這次維持原日期 ${dates}，麻煩照原訂時間進場`
  return `${greeting}，${answer}，請再按連結確認：${link}\n有問題再跟我說，謝謝！`
}

function monthDay(isoDate: string): string {
  const [, month, day] = isoDate.split('-').map(Number)
  return `${month}/${day}`
}

export function nextTradeMessage(caseName: string, notice: NextTradeNotice, link: string): string {
  const greeting = crewGreeting(notice.crewName, '師傅您好')
  return `${greeting}，${caseName}的${notice.doneTrade}已完工（${monthDay(notice.doneOn)}），您的${notice.trade}可以照 ${monthDay(notice.startsOn)} 進場，詳情與施工圖請看連結：${link}`
}

export function scheduleAnchor(scheduleId: number): string {
  return `schedule-${scheduleId}`
}
