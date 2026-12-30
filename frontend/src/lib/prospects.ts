import type { ClientIntake, Lead, LeadBoard, PausedLead } from '../api/types.ts'
import { daysAwaitingDesigner, houseTypeLabel, intakeAreaText, intakeTitle, openedUnfilled } from './clientIntakes.ts'
import { districtOf } from './crewCaseName.ts'
import { monthDay } from './dateText.ts'
import { formatMoney } from './format.ts'
import { lifestyleFacts, type IntakeFact } from './intakeLifestyle.ts'
import { intakeBudgetText } from './intakeBudget.ts'
import { longWaitDays } from './waitingSince.ts'
import { leadDetails, leadIdleText, leadsPath, leadStepLabels, leadTitle } from './leads.ts'
import { sentText } from './portfolio.ts'

export type Prospect = { key: string; name: string; lead?: Lead; paused?: PausedLead; intake?: ClientIntake }

export type ProspectGroups = { yours: Prospect[]; theirs: Prospect[]; paused: Prospect[]; closed: Prospect[] }

export function prospectGroups({ leads, paused }: Pick<LeadBoard, 'leads' | 'paused'>, intakes: ClientIntake[]): ProspectGroups {
  const keyOf = ({ kind, id }: Pick<Lead, 'kind' | 'id'>) => (kind === 'case' ? `case-${id}` : String(id))
  const intakeOf = ({ kind, id }: Pick<Lead, 'kind' | 'id'>) => intakes.find((intake) => (kind === 'intake' ? intake.id : intake.caseId) === id)
  const talking = leads.map((lead): Prospect => ({ key: keyOf(lead), name: leadTitle(lead), lead, intake: intakeOf(lead) }))
  const parked = paused.map((lead): Prospect => ({ key: keyOf(lead), name: leadTitle(lead), paused: lead, intake: intakeOf(lead) }))
  const listed = new Set([...talking, ...parked].map(({ intake }) => intake?.id))
  return {
    yours: talking.filter(({ lead }) => lead?.waitingFor === 'designer'),
    theirs: talking.filter(({ lead }) => lead?.waitingFor === 'client'),
    paused: parked,
    closed: intakes.filter(({ id, status }) => (status === 'converted' || status === 'disabled') && !listed.has(id)).map((intake) => ({ key: String(intake.id), name: intakeTitle(intake), intake })),
  }
}

export function prospectPath({ key }: Pick<Prospect, 'key'>): string {
  return `${leadsPath}?open=${key}`
}

export function findProspect({ yours, theirs, paused, closed }: ProspectGroups, key: string | null): Prospect | undefined {
  const all = [...yours, ...theirs, ...paused, ...closed]
  return key === null ? undefined : (all.find((prospect) => prospect.key === key) ?? all.find(({ intake }) => intake && String(intake.id) === key))
}

export type ProspectStage = { text: string; wait: string; late: boolean }

const dayMs = 24 * 60 * 60 * 1000

function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(to) - Date.parse(from)) / dayMs)
}

function untilText(days: number): string {
  return days <= 0 ? '今天' : days === 1 ? '明天' : `還有 ${days} 天`
}

export function prospectStage({ lead, intake }: { lead: Lead; intake?: ClientIntake }, today: string): ProspectStage {
  const { step, nextAppointment, metOn, stale } = lead
  if (step !== 'intake_submitted') {
    return { text: step === 'intake_waiting' && intake && openedUnfilled(intake) ? '看過調查，還沒填' : leadStepLabels[step], wait: leadIdleText(lead), late: stale }
  }
  if (nextAppointment) {
    return { text: `約好 ${[monthDay(nextAppointment.startsOn), nextAppointment.startsAt].filter(Boolean).join(' ')}`, wait: untilText(daysBetween(today, nextAppointment.startsOn)), late: false }
  }
  if (metOn) {
    const days = daysBetween(metOn, today)
    return { text: '見過了', wait: `見面後 ${days} 天`, late: days >= longWaitDays }
  }
  const days = intake ? daysAwaitingDesigner(intake, today) : lead.idleDays
  return { text: leadStepLabels[step], wait: days > 0 ? `等你 ${days} 天` : '今天填的', late: days >= longWaitDays }
}

function budgetWish(budget: number, budgetText = ''): string {
  if (budgetText) {
    return `預算 ${budgetText}${/^[\d.\s\-~～–—至到]+$/.test(budgetText) ? ' 萬' : ''}`
  }
  return budget <= 0 ? '' : `預算 ${budget % 10000 === 0 ? `${budget / 10000} 萬` : formatMoney(budget)}`
}

function areaText({ lead, intake }: Pick<Prospect, 'lead' | 'intake'>): string {
  return intakeAreaText({ areaPing: lead?.areaPing || intake?.areaPing || 0, areaText: intake?.areaText })
}

export function prospectWish({ lead, intake }: Pick<Prospect, 'lead' | 'intake'>): string {
  const address = lead?.address || intake?.address || ''
  const answered = [
    areaText({ lead, intake }),
    districtOf(address) || address,
    houseTypeLabel(intake?.houseType ?? ''),
    lead?.budget || lead?.budgetText ? budgetWish(lead.budget ?? 0, lead.budgetText) : budgetWish(intake?.budget ?? 0, intake?.budgetText),
    intake ? lifestyleFacts(intake.lifestyle).styles[0].text : '',
  ].filter(Boolean)
  return answered.join('・') || (intake?.note ?? '')
}

export function prospectDetails({ lead, intake }: { lead: Lead; intake?: ClientIntake }): string[] {
  return [
    ...leadDetails(lead.step === 'intake_submitted' ? { ...lead, nextAppointment: undefined } : lead),
    lead.step === 'intake_waiting' && intake?.portfolio ? sentText(intake.portfolio) : '',
  ].filter(Boolean)
}

export type ProfileGroup = { title: string; facts: IntakeFact[] }

export function profileGroups({ lead, intake }: Pick<Prospect, 'lead' | 'intake'>): ProfileGroup[] {
  const lifestyle = intake && lifestyleFacts(intake.lifestyle)
  const money = lead?.budget || lead?.budgetText ? { budget: lead.budget ?? 0, budgetText: lead.budgetText } : { budget: intake?.budget ?? 0, budgetText: intake?.budgetText }
  const groups: ProfileGroup[] = [
    {
      title: '房子',
      facts: [
        { title: '地址', text: lead?.address || intake?.address || '' },
        { title: '坪數', text: areaText({ lead, intake }) },
        { title: '屋況', text: houseTypeLabel(intake?.houseType ?? '') },
        ...(lifestyle ? [lifestyle.keep] : []),
      ],
    },
    {
      title: '預算與時間',
      facts: [
        { title: '預算', text: intakeBudgetText(money).replace('預算：', '') },
        { title: '希望完工', text: intake?.finishBy ? `${intake.finishBy.replace('-', ' 年 ')} 月` : '' },
      ],
    },
    { title: '空間與生活', facts: [...(lifestyle ? [lifestyle.rooms] : []), { title: '空間需求', text: intake?.spaces ?? '' }, ...(lifestyle?.habits ?? [])] },
    { title: '風格', facts: lifestyle?.styles ?? [] },
  ]
  return groups.map(({ title, facts }) => ({ title, facts: facts.filter(({ text }) => text) })).filter(({ facts }) => facts.length > 0)
}

export const prospectSteps = ['填調查', '約見面', '見面', '建案']

export function stepsDone({ step, nextAppointment, metOn }: Lead): number {
  if (step === 'intake_waiting') {
    return 0
  }
  if (step !== 'intake_submitted') {
    return prospectSteps.length
  }
  return metOn ? 3 : nextAppointment ? 2 : 1
}

export type ProspectEvent = { at: string; text: string }

export type ProspectHistory = { agreed: ProspectEvent[]; happened: ProspectEvent[] }

export function prospectHistory({ lead, paused, intake }: Pick<Prospect, 'lead' | 'paused' | 'intake'>, today: string): ProspectHistory {
  const portfolio = intake?.portfolio
  const remindedAt = lead?.lastRemindedAt ?? intake?.lastRemindedAt
  const remindCount = lead?.lastRemindedAt ? lead.remindCount : intake?.remindCount
  const next = lead?.nextAppointment
  const meeting = intake?.meetingOn && !intake.meetingMoving ? { startsOn: intake.meetingOn, startsAt: intake.meetingAt, title: '見面' } : null
  const met = meeting && meeting.startsOn < today ? meeting : null
  const coming = paused ? null : (next ?? (met ? null : meeting))
  const momentOf = ({ startsOn, startsAt }: { startsOn: string; startsAt?: string }) => `${startsOn}T${startsAt || '00:00'}:00+08:00`
  const events: [string | null | undefined, string][] = [
    [intake?.createdAt, '產生需求調查連結'],
    [portfolio?.updatedAt, '傳作品集'],
    [portfolio?.lastOpenedAt, `看作品集，共 ${portfolio?.openCount} 次`],
    [intake && openedUnfilled(intake) ? intake.lastOpenedAt : null, '打開需求調查，還沒填'],
    [intake?.submittedAt, '填好需求調查'],
    [intake?.updatedAt !== intake?.submittedAt ? intake?.updatedAt : null, '改了需求調查'],
    [remindedAt, `用 LINE 提醒${remindCount ? `，共 ${remindCount} 次` : ''}`],
    [met ? momentOf(met) : null, '見面'],
    [intake?.convertedAt, '建立案件'],
    [paused?.pausedAt, `暫不進行${paused?.reason ? `：${paused.reason}` : ''}`],
  ]
  return {
    agreed: coming ? [{ at: momentOf(coming), text: coming.title }] : [],
    happened: events.flatMap(([at, text]) => (at ? [{ at, text }] : [])).sort((a, b) => Date.parse(b.at) - Date.parse(a.at)),
  }
}
