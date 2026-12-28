import type { DesignBoardDeadline, DesignBoardEntry, DesignBoardGroup } from '../api/types.ts'
import { sortCaseAlerts, type CaseAlert } from './caseAlerts.ts'
import { estimatePath, listPath, selectionOrdersPath } from './casePlaces.ts'
import { caseSummaryAlerts } from './caseSummaryAlerts.ts'
import { clientTodoPath } from './clientTodoPath.ts'
import { canRemindTodo, remindedRecently, todoReminderMessage } from './clientTodoReminders.ts'
import { clientTodoActions } from './clientTodoText.ts'
import { formatDay, monthDay } from './dateText.ts'
import { designStepTarget, nextStepText } from './designStage.ts'
import { leftOpenText } from './leftOpen.ts'
import { listNames } from './clientListNames.ts'
import { leadAction } from './leadActions.ts'
import { leadIdleText } from './leads.ts'
import type { TaskGroup } from './taskOrder.ts'
import { daysBetween } from './todos.ts'
import { longWaitDays } from './waitingSince.ts'

export type BoardStep = { text: string; to: string }

const replyKinds: readonly TaskGroup[] = ['clientReplies', 'selectionsToRedo']
const workKinds: readonly TaskGroup[] = ['quoteCredit', 'selectionsToPrice', 'designSteps', 'selectionsToOrder']

const groups: { key: DesignBoardGroup; title: string }[] = [
  { key: 'holds_up', title: '會拖到開工' },
  { key: 'designer', title: '換你處理' },
  { key: 'client', title: '等業主' },
]

export type BoardGroup = { key: DesignBoardGroup; title: string; entries: DesignBoardEntry[] }

export function boardGroups(entries: DesignBoardEntry[]): BoardGroup[] {
  return groups.map((group) => ({ ...group, entries: entries.filter((entry) => entry.group === group.key) })).filter((group) => group.entries.length > 0)
}

function alertStep(caseId: number, { title, opens }: CaseAlert): BoardStep {
  if ('to' in opens) {
    return { text: title, to: opens.to }
  }
  return { text: title, to: 'tab' in opens ? `/cases/${caseId}?tab=${opens.tab}` : `/cases/${caseId}#${opens.section}` }
}

function firstAlert({ case: caseData }: DesignBoardEntry, kinds: readonly TaskGroup[], today: string): BoardStep | undefined {
  const alerts = caseSummaryAlerts(caseData, today).filter(({ like }) => like && kinds.includes(like))
  const [first] = sortCaseAlerts(alerts, today)
  return first && alertStep(caseData.id, first)
}

function leadStep({ lead }: DesignBoardEntry): BoardStep | undefined {
  if (!lead || lead.action.kind === 'open_case') {
    return undefined
  }
  const action = leadAction(lead)
  return 'to' in action ? { text: action.label, to: action.to } : undefined
}

function unsentStep({ case: { id }, unsent }: DesignBoardEntry): BoardStep | undefined {
  const to = unsent && clientTodoPath(id, unsent)
  return to ? { text: `還沒傳給業主：${clientTodoActions[unsent.kind]}`, to } : undefined
}

function leftOpenStep({ case: { id }, leftOpen = [] }: DesignBoardEntry): BoardStep | undefined {
  const [first] = leftOpen
  const others = leftOpen.length > 1 ? `，另有 ${leftOpen.length - 1} 張表` : ''
  return first && { text: `${listNames[first.kind]}${leftOpenText(first.undecided)}${others}`, to: listPath(first.kind, id) }
}

function clientStep({ case: { id }, waiting, waitingCount = 0, lead }: DesignBoardEntry): BoardStep {
  const to = waiting && clientTodoPath(id, waiting)
  if (to) {
    return { text: `等業主${clientTodoActions[waiting.kind]}${waitingCount > 1 ? `，另有 ${waitingCount - 1} 件` : ''}`, to }
  }
  return lead?.step === 'estimate_sent' ? { text: '等業主看概算', to: estimatePath(id) } : { text: '等業主回覆', to: `/cases/${id}` }
}

const comingTexts: Record<DesignBoardDeadline['kind'], (name: string) => string> = {
  design_step: (name) => `設計時程：${name}`,
  decide: (name) => `請業主選${name}`,
  order: (name) => `訂${name}`,
  start: () => '準備開工',
}

function comingStep({ case: { id }, deadline }: DesignBoardEntry): BoardStep {
  return deadline ? { text: comingTexts[deadline.kind](deadline.name ?? ''), to: deadlinePath(id, deadline) } : { text: '看案件', to: `/cases/${id}` }
}

export function boardStep(entry: DesignBoardEntry, today: string): BoardStep {
  if (entry.waitingFor === 'client') {
    return clientStep(entry)
  }
  return firstAlert(entry, replyKinds, today) ?? leadStep(entry) ?? unsentStep(entry) ?? firstAlert(entry, workKinds, today) ?? leftOpenStep(entry) ?? comingStep(entry)
}

export function boardMeanwhile({ case: { id }, waitingFor, lead, stage }: DesignBoardEntry): BoardStep | undefined {
  const next = waitingFor === 'client' ? lead?.nextStep : undefined
  if (!next) {
    return undefined
  }
  const target = designStepTarget(id, next)
  return { text: `可以先做：${nextStepText(next, stage?.intakeAnswered)}`, to: 'to' in target ? target.to : `/cases/${id}?tab=${target.tab}` }
}

export function boardWait({ waitingFor, days, idle }: DesignBoardEntry): { text: string; late: boolean } {
  const late = days >= longWaitDays
  if (idle) {
    return { text: leadIdleText({ idleDays: days }), late }
  }
  if (waitingFor === 'client') {
    return { text: days > 0 ? `等業主 ${days} 天` : '今天才給業主', late }
  }
  return { text: days > 0 ? `等你 ${days} 天` : '業主今天回覆', late }
}

const deadlinePaths: Record<DesignBoardDeadline['kind'], (caseId: number) => string> = {
  design_step: (caseId) => `/cases/${caseId}?tab=design-steps`,
  decide: (caseId) => `/cases/${caseId}?tab=selections`,
  order: selectionOrdersPath,
  start: (caseId) => `/cases/${caseId}?tab=schedule`,
}

function deadlinePath(caseId: number, { kind }: DesignBoardDeadline): string {
  return deadlinePaths[kind](caseId)
}

const deadlineNames: Record<DesignBoardDeadline['kind'], (name: string) => string> = {
  design_step: (name) => name,
  decide: (name) => `業主要選好${name}`,
  order: (name) => `${name}要下訂`,
  start: () => '開工',
}

function daysLeft(on: string, today: string): string {
  const left = daysBetween(today, on)
  if (left < 0) {
    return `過了 ${-left} 天`
  }
  return left === 0 ? '今天' : `還有 ${left} 天`
}

export function boardDeadline({ deadline, startOn, holdUp }: DesignBoardEntry, today: string): { text: string; late: boolean } | undefined {
  if (!deadline || (holdUp?.kind === deadline.kind && holdUp.name === deadline.name)) {
    return undefined
  }
  const start = startOn && deadline.kind !== 'start' && !holdUp?.startOn ? `，${monthDay(startOn)} 開工` : ''
  return { text: `${formatDay(deadline.on)}${deadlineNames[deadline.kind](deadline.name ?? '')}，${daysLeft(deadline.on, today)}${start}`, late: deadline.on < today }
}

export function boardHoldUp({ case: { id }, stage, holdUp }: DesignBoardEntry, today: string): BoardStep | undefined {
  if (!holdUp) {
    return undefined
  }
  const { kind, startOn = '', readyOn = '', orderBy = '', name = '', trade = '', scheduled = false } = holdUp
  switch (kind) {
    case 'building':
      return { text: '師傅已經進場，報價還沒簽', to: `/cases/${id}?tab=quotes` }
    case 'design':
      if (stage?.steps.some(({ key, state }) => key === 'quote' && state === 'done')) {
        return { text: `${monthDay(startOn)} ${startOn < today ? '就該' : '要'}開工，報價還沒簽`, to: `/cases/${id}?tab=quotes` }
      }
      return { text: startOn < today ? `${monthDay(startOn)} 就該開工，設計還沒做完` : `${monthDay(startOn)} 要開工，照${scheduled ? '設計時程' : '一般進度'} ${monthDay(readyOn)} 才做完`, to: `/cases/${id}?tab=design-steps` }
    default:
      return { text: `${name}${kind === 'decide' ? '還沒選' : '還沒訂'}：最晚 ${monthDay(orderBy)} 要訂，${trade} ${monthDay(startOn)} 進場`, to: kind === 'decide' ? `/cases/${id}?tab=selections` : selectionOrdersPath(id) }
  }
}

export function boardReminder({ case: caseData, waitingFor, waiting, days }: DesignBoardEntry, today: string): { message: string; due: boolean } | undefined {
  if (waitingFor !== 'client' || !waiting?.token || (waiting.signFrom ?? '') > today) {
    return undefined
  }
  return { message: todoReminderMessage(caseData, waiting), due: (days >= longWaitDays || canRemindTodo(waiting, today)) && !remindedRecently(waiting, today) }
}
