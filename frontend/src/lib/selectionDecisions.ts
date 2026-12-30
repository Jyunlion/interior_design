import type { OpenDecision, SelectionDecision, Selection, DueSelectionOrder } from '../api/types.ts'
import type { SelectionGroup } from './selections.ts'
import { formatDay, addDays } from './dateText.ts'

export function datedDecisions(decisions: OpenDecision[] = []): OpenDecision[] {
  return decisions.filter((decision) => decision.by)
}

export function undatedDecisionsText(decisions: OpenDecision[] = []): string {
  const undated = decisions.filter((decision) => !decision.by)
  if (undated.length === 0 || undated.length === decisions.length) {
    return ''
  }
  return `另外 ${undated.length} 項沒寫決定期限：${undated.map(selectionTitle).join('、')}`
}

export function dueDecisions(decisions: OpenDecision[] | undefined, today: string): OpenDecision[] {
  return datedDecisions(decisions).filter((decision) => decision.by <= addDays(today, soonDays))
}

export function firstDecideDay(decisions: OpenDecision[] | undefined): string | undefined {
  return datedDecisions(decisions)[0]?.by
}

export function decisionLine(decision: OpenDecision, today: string): string {
  return `${selectionTitle(decision)} ${formatDay(decision.by)}${decision.by < today ? '就該決定了' : '前要決定'}`
}

export function dueDecisionText(decisions: OpenDecision[] | undefined, today: string): string {
  const due = dueDecisions(decisions, today)
  if (due.length === 0) {
    return ''
  }
  return due.length === 1 ? decisionLine(due[0], today) : `${due.length} 項選材要決定，最早 ${formatDay(due[0].by)}`
}

export function firstToDecide(groups: SelectionGroup[]): SelectionGroup[] {
  const day = (group: SelectionGroup) => group.options[0].decision?.by || '9999-12-31'
  return [...groups].sort((a, b) => day(a).localeCompare(day(b)))
}

type Entry = Pick<SelectionDecision, 'trade' | 'placement'>

export const placementNames = { furniture: '擺場', curtain_install: '窗簾安裝' }

export function entryText({ trade, placement }: Entry, day: string): string {
  return placement ? `${placementNames[placement]} ${formatDay(day)}` : `${trade} ${formatDay(day)}進場`
}

export function noEntryDay({ trade, placement }: Entry): string {
  return placement ? '還沒訂擺場日' : trade ? `還沒排${trade}進場` : ''
}

export function whyNoDecideDay({ source, crewSupplied, trade, crewStartsOn, placement }: SelectionDecision): string {
  if (source === 'cleared') {
    return '您取消了期限'
  }
  if (crewSupplied) {
    return '師傅自備'
  }
  return crewStartsOn ? '還沒填交期' : noEntryDay({ trade, placement }) || '沒設工種'
}

export const leadTimeChoices = [
  { days: 0, label: '現貨' },
  { days: 7, label: '1 週' },
  { days: 14, label: '2 週' },
  { days: 28, label: '4 週' },
  { days: 42, label: '6 週' },
  { days: 56, label: '8 週' },
  { days: 84, label: '12 週' },
] as const

const usualDaysToDecide = 7

export function missesOnlyLeadTime({ by, ruleDay, source, crewSupplied, crewStartsOn }: SelectionDecision): boolean {
  return !by && !ruleDay && source !== 'cleared' && !crewSupplied && Boolean(crewStartsOn)
}

export function asksForLeadTime(decision: SelectionDecision, leadDays: number | undefined): boolean {
  return (leadDays !== undefined || missesOnlyLeadTime(decision)) && Boolean(decision.crewStartsOn)
}

export function suggestedDecideDay(decision: Pick<SelectionDecision, 'ruleDay' | 'crewStartsOn'> | null | undefined, today: string): string {
  if (decision?.ruleDay && decision.ruleDay >= today) {
    return decision.ruleDay
  }
  const usual = addDays(today, usualDaysToDecide)
  const latest = decision?.crewStartsOn ? addDays(decision.crewStartsOn, -soonDays) : usual
  const day = latest < usual ? latest : usual
  return day < today ? today : day
}

export function groupsWithoutDay(groups: SelectionGroup[]): SelectionGroup[] {
  return groups.filter(({ options: [{ decision }] }) => decision && !decision.by && decision.source !== 'cleared' && !decision.crewSupplied)
}

export function sharedDecideDay(groups: SelectionGroup[], today: string): string {
  return groups.map((group) => suggestedDecideDay(group.options[0].decision, today)).sort()[0] ?? today
}

export function selectionTitle(selection: Pick<Selection, 'location' | 'item'>): string {
  return [selection.location, selection.item].filter(Boolean).join('・')
}

export const soonDays = 3

export function dueSelectionTiming([first]: DueSelectionOrder[], today: string): string {
  if (!first.orderBy) {
    return `${entryText(first, first.crewStartsOn)}，還沒填交期`
  }
  return first.orderBy < today ? `${formatDay(first.orderBy)}就該訂了` : `最晚 ${formatDay(first.orderBy)}訂`
}

export function dueSelectionTitle(due: DueSelectionOrder[]): string {
  return due.length === 1 ? `選材該下訂：${due[0].name}` : `選材該下訂 ${due.length} 項`
}
