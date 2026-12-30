import type { ShareCrew } from '../api/types.ts'
import { claimableOnceDone } from './claimStages.ts'
import { laborReportDates } from './crewLabor.ts'
import { taipeiDay } from './dateText.ts'
import { openReturnedClaims } from './crewClaims.ts'
import { crewReviewState } from './crewDoneReview.ts'
import { crewPayAckPending } from './crewPay.ts'
import { owedPhotoItems } from './photoLists.ts'
import { asksLeave } from './leaveSite.ts'
import { asksTakeOver } from './takeOver.ts'
import { crewOrderWaiting } from './workOrderText.ts'

export type CrewFocus = 'confirm' | 'drawing' | 'pay' | 'go' | 'takeOver' | 'arrive' | 'labor' | 'leave' | 'finish' | 'rework' | 'leftover' | 'punch' | 'photos' | 'returned' | 'claim' | 'wait'

export type CrewBlock =
  | 'holds'
  | 'rescheduleNotice'
  | 'signer'
  | 'confirm'
  | 'reschedule'
  | 'drawingUpdates'
  | 'contentUpdate'
  | 'pay'
  | 'takeOver'
  | 'go'
  | 'labor'
  | 'laborToday'
  | 'leave'
  | 'finish'
  | 'issueEntry'
  | 'rework'
  | 'done'
  | 'photos'
  | 'handoffs'
  | 'rules'
  | 'standards'
  | 'drawings'
  | 'outlets'
  | 'lights'
  | 'doors'
  | 'aircons'
  | 'cabinets'
  | 'punch'
  | 'selections'
  | 'work'
  | 'materials'
  | 'returned'
  | 'extraPay'
  | 'claimNow'
  | 'claimWait'
  | 'claims'
  | 'doneReport'
  | 'issues'
  | 'requests'
  | 'otherDrawings'
  | 'neighbors'
  | 'entryRecord'
  | 'calendar'
  | 'map'

export function hasStarted(crew: Pick<ShareCrew, 'confirmedAt' | 'doneAt' | 'startsOn'>, today: string): boolean {
  return !crew.doneAt && crew.confirmedAt !== null && crew.startsOn <= today
}

export function asksArrival({ startsOn, arrivedAt, labor, takeOver }: Pick<ShareCrew, 'startsOn' | 'arrivedAt' | 'labor' | 'takeOver'>, today: string): boolean {
  const lookedAhead = takeOver?.answer !== undefined && taipeiDay(takeOver.answer.at) !== today
  return startsOn === today && !arrivedAt && !labor && (!takeOver || lookedAhead)
}

export function pastLastDay(crew: Pick<ShareCrew, 'doneAt' | 'endsOn'>, today: string): boolean {
  return !crew.doneAt && crew.endsOn < today
}

export function punchWaiting(crew: Pick<ShareCrew, 'punchItems'>): boolean {
  return (crew.punchItems ?? []).some((item) => !item.fixReport)
}

function laborUnreported(crew: Pick<ShareCrew, 'labor'>): boolean {
  return Boolean(crew.labor) && crew.labor?.days.length === 0
}

function reportsWorkedDays(crew: Pick<ShareCrew, 'labor' | 'startsOn' | 'doneAt'>, today: string): boolean {
  const doneOn = crew.doneAt ? taipeiDay(crew.doneAt) : today
  return laborUnreported(crew) && laborReportDates(today, crew.startsOn).some((day) => day <= doneOn)
}

function doneFocus(crew: ShareCrew, today: string): CrewFocus {
  const review = crewReviewState(crew)
  if (review === 'rework') {
    return 'rework'
  }
  if (crew.unfinished.length > 0) {
    return 'leftover'
  }
  if (punchWaiting(crew)) {
    return 'punch'
  }
  if (owedPhotoItems(crew.photoItems ?? []).some((item) => item.askedAgain || review === 'pending')) {
    return 'photos'
  }
  if (openReturnedClaims(crew.claims ?? []).length > 0) {
    return 'returned'
  }
  if (!crew.pay && !crew.labor && crewOrderWaiting(crew.workOrders ?? [])) {
    return 'pay'
  }
  if (reportsWorkedDays(crew, today)) {
    return 'labor'
  }
  return claimableOnceDone(crew) > 0 ? 'claim' : 'wait'
}

export function claimWaitText(crew: ShareCrew, today: string): string {
  const confirming = crewReviewState(crew) === 'confirmed' ? '' : '確認完工、'
  if (crew.awaitsPay) {
    return `等設計師${confirming}填工錢`
  }
  return laborUnreported(crew) && !reportsWorkedDays(crew, today) ? `等設計師${confirming}補記出工` : ''
}

export function afterDoneClaim(crew: ShareCrew, today: string): CrewBlock | null {
  if (!crew.doneAt) {
    return null
  }
  if (openReturnedClaims(crew.claims ?? []).length > 0) {
    return 'returned'
  }
  if (claimableOnceDone(crew) > 0) {
    return 'claimNow'
  }
  return claimWaitText(crew, today) ? 'claimWait' : null
}

export function crewFocus(crew: ShareCrew, today: string): CrewFocus {
  if (crew.doneAt || crewReviewState(crew) === 'rework') {
    return doneFocus(crew, today)
  }
  const late = pastLastDay(crew, today)
  if (!crew.confirmedAt && !late) {
    return 'confirm'
  }
  if ((crew.drawingUpdates ?? []).length > 0) {
    return 'drawing'
  }
  if (late) {
    return 'finish'
  }
  if (hasStarted(crew, today)) {
    if (crew.startsOn === today && asksTakeOver(crew)) {
      return 'takeOver'
    }
    if (asksArrival(crew, today)) {
      return 'arrive'
    }
    const unreportedToday = crew.labor && !crew.labor.days.some((day) => day.workOn === today)
    return unreportedToday ? 'labor' : crew.labor && asksLeave(crew) ? 'leave' : 'finish'
  }
  return crewPayAckPending(crew) ? 'pay' : 'go'
}

function claimSentText(crew: Pick<ShareCrew, 'claims'>): string {
  const statuses = (crew.claims ?? []).map(({ status }) => status)
  if (statuses.includes('pending')) {
    return '請款已送出，等設計師核對'
  }
  return statuses.includes('recorded') ? '請款已核對，等設計師付款' : ''
}

export function doneWaitText(crew: ShareCrew, today: string): string {
  if (crew.contentUpdate?.afterDone || afterDoneClaim(crew, today)) {
    return ''
  }
  return claimSentText(crew) || (crewReviewState(crew) === 'pending' ? '等設計師確認，現在不用做什麼' : '')
}

const focusBlocks: Record<CrewFocus, CrewBlock[]> = {
  confirm: ['confirm', 'reschedule'],
  drawing: ['drawingUpdates'],
  pay: ['entryRecord', 'pay'],
  go: ['go', 'entryRecord'],
  takeOver: ['takeOver', 'labor', 'laborToday', 'finish', 'issueEntry', 'issues'],
  arrive: ['finish', 'issueEntry', 'issues'],
  labor: ['labor', 'finish', 'issueEntry', 'issues'],
  leave: ['laborToday', 'leave', 'finish', 'issueEntry', 'issues'],
  finish: ['laborToday', 'finish', 'issueEntry', 'issues'],
  rework: ['rework'],
  leftover: ['done'],
  punch: ['punch'],
  photos: ['photos'],
  returned: ['returned', 'claims'],
  claim: ['claimNow', 'done'],
  wait: ['claimWait', 'done'],
}

const usualOrder: CrewBlock[] = [
  'done',
  'drawingUpdates',
  'contentUpdate',
  'takeOver',
  'leave',
  'photos',
  'handoffs',
  'rules',
  'standards',
  'drawings',
  'outlets',
  'lights',
  'doors',
  'aircons',
  'cabinets',
  'punch',
  'selections',
  'work',
  'materials',
  'returned',
  'extraPay',
  'pay',
  'laborToday',
  'labor',
  'claims',
  'doneReport',
  'issueEntry',
  'issues',
  'requests',
  'otherDrawings',
  'neighbors',
  'map',
  'entryRecord',
  'calendar',
  'reschedule',
  'finish',
]

const nothingToSign: CrewFocus[] = ['go', 'wait']

type LayoutOptions = { started: boolean; tomorrow: boolean; payPending: boolean; nameKnown: boolean; claim?: CrewBlock | null; contentChanged?: boolean; changedAfterDone?: boolean; late?: boolean; going?: boolean; takesOver?: boolean; leaves?: boolean }

function mainBlocks(focus: CrewFocus, { started, tomorrow, payPending, claim, contentChanged, changedAfterDone, late, going, takesOver, leaves }: LayoutOptions): CrewBlock[] {
  const claims: CrewBlock[] = claim && !focusBlocks[focus].includes(claim) ? [claim] : []
  const working: CrewBlock[] = focus === 'drawing' && started ? ['finish', 'issueEntry', 'issues'] : []
  const moreDays: CrewBlock[] = late ? ['reschedule'] : []
  const planning: CrewBlock[] = focus === 'go' && !tomorrow ? ['calendar'] : []
  const answered: CrewBlock[] = focus === 'pay' && going ? ['go'] : []
  const money: CrewBlock[] = payPending && focus !== 'pay' ? ['pay'] : []
  const changes: CrewBlock[] = contentChanged ? ['contentUpdate'] : []
  const leaving: CrewBlock[] = leaves && focus !== 'leave' ? ['leave'] : []
  if (changedAfterDone) {
    return [...leaving, 'contentUpdate', ...focusBlocks[focus], ...claims, ...money]
  }
  const arrived: CrewBlock[] = takesOver && (focus === 'labor' || focus === 'finish') ? ['takeOver'] : []
  return [...leaving, ...arrived, ...focusBlocks[focus], ...answered, ...changes, ...claims, ...working, ...moreDays, ...planning, ...money]
}

export function crewLayout(focus: CrewFocus, options: LayoutOptions): CrewBlock[] {
  const main = mainBlocks(focus, options)
  const rest = usualOrder.filter((block) => !main.includes(block))
  const top: CrewBlock[] = ['holds', 'rescheduleNotice']
  if (!options.nameKnown) {
    return [...top, 'signer', ...main, ...rest]
  }
  return nothingToSign.includes(focus) ? [...top, ...main, ...rest, 'signer'] : [...top, ...main, 'signer', ...rest]
}

export function crewDefectsFirst(nameKnown: boolean): CrewBlock[] {
  return nameKnown ? ['punch'] : ['signer', 'punch']
}
