import type { Appointment, AppointmentReminder, CrewAssignment, CrewReminder, DayReminders, DayWrapUp, PayNotice, SiteLog, SiteVisit, WrapUpAgreement, WrapUpCrewFix, WrapUpDelivery, WrapUpMissingDrawings, WrapUpUnseenChange } from '../api/types.ts'
import { appointmentReplyState, appointmentWhen } from './appointments.ts'
import { schedulePath } from './casePlaces.ts'
import { fixerName, holdsUpNextCrew, nextCrewText } from './crewFixes.ts'
import { contentSectionNames } from './crewSections.ts'
import { scheduledCrewsOnDay } from './crewsOnDay.ts'
import { addDays, formatDayRange, taipeiDay } from './dateText.ts'
import { stillOn } from './appointmentDays.ts'
import { appointmentReminderKey, crewReminderKey } from './dayReminders.ts'
import { formatMoney, formatNearDateTime, timeInTaipei } from './format.ts'
import { paidText, whatFor } from './payouts.ts'
import { opensInForm, photoCount, quickKinds, sendsByItself, type QuickDraft } from './quickDrafts.ts'
import { photoOnlySummary } from './quickLog.ts'
import { crewPrefillLines } from './schedule.ts'
import { stillUncovered, visitGroups } from './siteVisit.ts'
import type { Ticks } from './siteVisitTicks.ts'
import { caseVisitsPath } from './agendaPath.ts'

export type HalfDoneVisit = { caseId: number; visit: SiteVisit; ticks: Ticks }

export type LogSite = { caseId: number; caseName: string; day: string; crews: string[]; trades: string[]; photoIds: number[]; log: SiteLog | null; needsWords: boolean }

type Row = { key: string; forTomorrow: boolean; title: string; detail: string; skipLabel: string }

export type WrapUpItem = Row &
  (
    | { kind: 'visit'; to: string }
    | { kind: 'drawings'; missing: WrapUpMissingDrawings }
    | { kind: 'changes'; change: WrapUpUnseenChange }
    | { kind: 'fix'; fix: WrapUpCrewFix }
    | { kind: 'crew'; crew: CrewReminder }
    | { kind: 'appointment'; appointment: AppointmentReminder }
    | { kind: 'agreement'; agreement: WrapUpAgreement; needsLine: boolean; needsDates: boolean }
    | { kind: 'log'; site: LogSite }
    | { kind: 'draft'; draft: QuickDraft }
    | { kind: 'delivery'; delivery: WrapUpDelivery }
    | { kind: 'payNotice'; notice: PayNotice }
    | { kind: 'leave'; caseId: number; caseName: string }
  )

export type WrapUpSources = {
  wrapUp: DayWrapUp
  reminders: DayReminders
  schedule: CrewAssignment[]
  visits: HalfDoneVisit[]
  drafts: QuickDraft[]
  reminded: string[]
}

const leaveIt = '今天先略過'
const namesListed = 2
const loggedElsewhere = 'progress'

const joined = (...parts: (string | false | null | undefined)[]) => parts.filter(Boolean).join('・')

export const datesKey = (agreementId: number) => `dates-${agreementId}`

function visitItems({ visits, drafts }: WrapUpSources): WrapUpItem[] {
  return visits.flatMap(({ caseId, visit, ticks }): WrapUpItem[] => {
    const sources = { caseId, visit, ticks, drafts }
    const lines = visitGroups(sources).flatMap(({ sections }) => sections.flatMap((section) => section.lines)).filter(({ key }) => key !== loggedElsewhere)
    const open = lines.filter(({ done }) => !done)
    if (visit.archived || visit.sample || open.length === 0 || open.length === lines.length) {
      return []
    }
    const row = { key: `visit-${caseId}`, kind: 'visit' as const, to: `/cases/${caseId}/site-visit`, skipLabel: leaveIt }
    const uncovered = stillUncovered(sources)
    if (uncovered) {
      return [{ ...row, forTomorrow: true, title: `${uncovered.names.slice(0, namesListed).join('、')}還沒拍`, detail: joined(visit.caseName, `${uncovered.by}就蓋住`) }]
    }
    return [{ ...row, forTomorrow: false, title: `到場清單還差 ${open.length} 件`, detail: joined(visit.caseName, open.slice(0, namesListed).map(({ title }) => title).join('、')) }]
  })
}

function drawingsItem(missing: WrapUpMissingDrawings): WrapUpItem {
  return { key: `drawings-${missing.caseId}`, kind: 'drawings', forTomorrow: true, title: `還沒有圖：${missing.names.join('、')}`, detail: joined(`明天${missing.trades.join('、')}進場 ${missing.caseName}`), skipLabel: '', missing }
}

export const changesKey = ({ assignmentId }: Pick<WrapUpUnseenChange, 'assignmentId'>) => `changes-${assignmentId}`

function changesItem(change: WrapUpUnseenChange): WrapUpItem {
  const changed = [...change.drawings, ...change.sections.map((section) => contentSectionNames[section])].join('、')
  return { key: changesKey(change), kind: 'changes', forTomorrow: true, title: `${[change.trade, change.crewName].filter(Boolean).join(' ')}還沒看過修改`, detail: joined(changed, `明天進場 ${change.caseName}`), skipLabel: leaveIt, change }
}

export const fixDetail = (fix: WrapUpCrewFix, today: string) => joined(nextCrewText(fix, today), fix.caseName, fix.description)

const canWait = (fix: WrapUpCrewFix, day: string) => fix.state === 'waiting' && !holdsUpNextCrew(fix, day)

export function fixesAwaited({ day, crewFixes = [] }: DayWrapUp): WrapUpCrewFix[] {
  return crewFixes.filter((fix) => canWait(fix, day))
}

function fixItem(fix: WrapUpCrewFix, today: string): WrapUpItem {
  const who = fixerName(fix)
  const titles = { unsent: `請${who}回來改，還沒傳`, waiting: `等${who}回來改`, reported: `${who}說改好了，還沒看`, done: '' }
  return { key: `fix-${fix.state}-${fix.issueId}`, kind: 'fix', forTomorrow: true, title: titles[fix.state], detail: fixDetail(fix, today), skipLabel: leaveIt, fix }
}

export const needsNothing = ({ kind }: WrapUpItem) => kind === 'delivery'

export const stillOwed = ({ kind }: WrapUpItem) => kind === 'changes' || kind === 'payNotice' || kind === 'fix'

export function wrapUpConclusion(skipped: WrapUpItem[]): string {
  const waiting = (kind: WrapUpItem['kind']) => skipped.filter((item) => item.kind === kind).length
  const unseen = waiting('changes')
  const untold = waiting('payNotice')
  const unfixed = waiting('fix')
  if (unseen + untold + unfixed > 0) {
    return [unseen > 0 && `明天還有 ${unseen} 組師傅沒看過修改`, untold > 0 && `還有 ${untold} 位師傅沒通知付款`, unfixed > 0 && `還有 ${unfixed} 件等師傅回來改`].filter(Boolean).join('，')
  }
  return skipped.length > 0 ? `今天收完了，略過 ${skipped.length} 件` : '今天都收好了'
}

function crewItem(crew: CrewReminder): WrapUpItem {
  const asked = crew.sentAt ? `${formatNearDateTime(crew.sentAt)} 傳過，還沒回` : '還沒回覆能不能來'
  return {
    key: `crew-${crew.id}`,
    kind: 'crew',
    forTomorrow: true,
    title: [crew.trade, crew.crewName].filter(Boolean).join(' '),
    detail: joined(`明天進場 ${crew.caseName}`, crew.reschedule ? `想改到 ${formatDayRange(crew.reschedule.startsOn, crew.reschedule.endsOn)}` : asked),
    skipLabel: leaveIt,
    crew,
  }
}

function appointmentItem(appointment: AppointmentReminder): WrapUpItem {
  const { intakeId, caseName, startsAt, title, place, reply } = appointment
  const waiting = intakeId ? '還沒跟對方確認' : reply ? `業主想改到 ${appointmentWhen(reply)}` : appointmentReplyState(appointment).label
  return {
    key: appointmentReminderKey(appointment),
    kind: 'appointment',
    forTomorrow: true,
    title: [`明天 ${startsAt}`.trim(), intakeId ? `見${caseName || '新客'}` : title].join(' '),
    detail: joined(!intakeId && caseName, place, waiting),
    skipLabel: '不用再確認',
    appointment,
  }
}

function agreementItem(agreement: WrapUpAgreement, skips: string[], tomorrow: string): WrapUpItem | null {
  const { id, kind, text, crewName, toldAt, datesSettled, visit } = agreement
  const needsLine = !toldAt
  const needsDates = kind === 'date' && visit !== null && !datesSettled && !skips.includes(datesKey(id))
  if (!needsLine && !needsDates) {
    return null
  }
  return {
    key: `agreement-${id}`,
    kind: 'agreement',
    forTomorrow: kind === 'date' && visit !== null && visit.startsOn <= tomorrow,
    title: `「${text}」`,
    detail: joined(`和${crewName.trim() || '師傅'}電話講好的`, visit && `${visit.caseName} ${visit.trade.trim()}`),
    skipLabel: leaveIt,
    agreement,
    needsLine,
    needsDates,
  }
}

function logText({ log, needsWords, photoIds, crews }: LogSite): string {
  const photos = photoIds.length > 0 && `今天拍了 ${photoIds.length} 張`
  if (!log) {
    return joined('還沒寫日誌', crews.length > 0 && `${crews.join('、')}在場`, photos)
  }
  return needsWords ? `日誌只有 ${log.photoIds.length + photoIds.length} 張照片，還沒寫說明` : `日誌寫好了，${photoIds.length} 張照片還沒放進去`
}

function wroteWords({ summary, captions }: SiteLog): boolean {
  return summary.trim() !== photoOnlySummary || Object.values(captions ?? {}).some(Boolean)
}

function logItems({ wrapUp: { day, sites }, schedule, drafts }: WrapUpSources): WrapUpItem[] {
  const onSite = scheduledCrewsOnDay(schedule, day)
  const names = new Map([...onSite.map(({ caseId, caseName }) => [caseId, caseName] as const), ...sites.map(({ caseId, caseName }) => [caseId, caseName] as const)])
  const written = new Set(drafts.filter(({ kind, day: draftDay }) => kind === 'log' && draftDay === day).map(({ caseId }) => caseId))
  return [...names].flatMap(([caseId, caseName]): WrapUpItem[] => {
    const known = sites.find((site) => site.caseId === caseId)
    const log = known?.log ?? null
    const needsWords = !log || !wroteWords(log)
    const photoIds = known?.photoIds ?? []
    if (written.has(caseId) || (!needsWords && photoIds.length === 0)) {
      return []
    }
    const crews = onSite.filter((crew) => crew.caseId === caseId)
    const site: LogSite = { caseId, caseName, day, crews: crewPrefillLines(crews, day), trades: [...new Set(crews.map(({ trade }) => trade))], photoIds, log, needsWords }
    return [{ key: `log-${caseId}`, kind: 'log', forTomorrow: false, title: caseName, detail: logText(site), skipLabel: log ? '這樣就好' : '今天不用寫日誌', site }]
  })
}

function askedToCheck({ dayRate, laborDays, doneAt }: CrewAssignment, day: string): boolean {
  return Boolean(dayRate) || (laborDays ?? []).some(({ workOn }) => workOn === day) || (doneAt !== null && taipeiDay(doneAt) === day)
}

function leaveItems({ wrapUp: { day, leaves }, schedule }: WrapUpSources): WrapUpItem[] {
  if (!leaves) {
    return []
  }
  const crews = scheduledCrewsOnDay(schedule, day).filter((crew) => askedToCheck(crew, day))
  const sites = new Map(crews.map(({ caseId, caseName }) => [caseId, caseName]))
  return [...sites].flatMap(([caseId, caseName]): WrapUpItem[] => {
    const left = leaves.filter((leave) => leave.caseId === caseId)
    if (left.some(({ last }) => last)) {
      return []
    }
    const latest = left.at(-1)
    const names = crews.filter((crew) => crew.caseId === caseId).map(({ trade, crewName }) => [trade, crewName].filter(Boolean).join(' '))
    return [
      {
        key: `leave-${caseId}`,
        kind: 'leave',
        forTomorrow: false,
        title: latest ? `${caseName}沒人說門鎖了` : `${caseName}離開前沒人確認`,
        detail: latest ? `${latest.crew} ${timeInTaipei(latest.at)} 說都好了，那時還有人在` : `水、電、門、垃圾・今天${names.join('、')}在場`,
        skipLabel: leaveIt,
        caseId,
        caseName,
      },
    ]
  })
}

function draftItem(draft: QuickDraft): WrapUpItem {
  const { id, kind, caseName, value } = draft
  const photos = photoCount(draft)
  const withoutAmount = kind === 'expense' && !String(value?.amount ?? '').trim()
  return {
    key: `draft-${id}`,
    kind: 'draft',
    forTomorrow: false,
    title: withoutAmount ? '支出還沒打金額' : `${quickKinds[kind]}寫到一半，還沒存`,
    detail: joined(caseName, photos > 0 && `${photos} 張照片`, '只在這台裝置'),
    skipLabel: leaveIt,
    draft,
  }
}

function deliveryItem(delivery: WrapUpDelivery): WrapUpItem {
  return { key: `delivery-${delivery.id}`, kind: 'delivery', forTomorrow: false, title: delivery.item, detail: joined('到貨了，還沒記多少錢', delivery.caseName, delivery.vendor), skipLabel: '不用記支出', delivery }
}

function payNoticeItem(notice: PayNotice): WrapUpItem {
  const ids = notice.items.map(({ expenseId }) => expenseId)
  return { key: `paid-${ids.join('-')}`, kind: 'payNotice', forTomorrow: false, title: `${notice.name} ${formatMoney(notice.total)}`, detail: joined(`${paidText(notice)}，還沒通知`, whatFor(notice.items)), skipLabel: leaveIt, notice }
}

const confirmed = ({ reply, agreed }: Appointment) => agreed || reply?.status === 'ok'

export function wrapUpItems(sources: WrapUpSources, skips: string[]): WrapUpItem[] {
  const { wrapUp, reminders, drafts, reminded } = sources
  const tomorrow = addDays(wrapUp.day, 1)
  const agreements = wrapUp.agreements.map((agreement) => agreementItem(agreement, skips, tomorrow)).filter((item) => item !== null)
  const items = [
    ...visitItems(sources),
    ...wrapUp.missingDrawings.map(drawingsItem),
    ...wrapUp.unseenChanges.filter((change) => !reminded.includes(changesKey(change))).map(changesItem),
    ...(wrapUp.crewFixes ?? []).filter((fix) => !canWait(fix, wrapUp.day)).map((fix) => fixItem(fix, wrapUp.day)),
    ...reminders.crews.filter((crew) => (crew.confirmedAt === null || crew.reschedule !== null) && !reminded.includes(crewReminderKey(crew))).map(crewItem),
    ...stillOn(reminders.appointments).filter((appointment) => !confirmed(appointment) && !reminded.includes(appointmentReminderKey(appointment))).map(appointmentItem),
    ...leaveItems(sources),
    ...wrapUp.payNotices.map(payNoticeItem),
    ...agreements,
    ...logItems(sources),
    ...drafts.filter((draft) => opensInForm(draft.kind) && !sendsByItself(draft)).map(draftItem),
    ...wrapUp.deliveries.map(deliveryItem),
  ]
  return [...items.filter(({ forTomorrow }) => forTomorrow), ...items.filter(({ forTomorrow }) => !forTomorrow)]
}

export type FirstThing = { time: string; what: string; place: string; to: string }

export type Tomorrow = { day: string; first: FirstThing | null; others: { key: string; text: string; to: string }[] }

export function tomorrowPlan(visits: AppointmentReminder[], schedule: CrewAssignment[], day: string): Tomorrow {
  const meetings = stillOn(visits).filter(({ startsOn }) => startsOn === day).sort((a, b) => (a.startsAt || '99').localeCompare(b.startsAt || '99'))
  const crews = scheduledCrewsOnDay(schedule, day).sort((a, b) => Number(b.startsOn === day) - Number(a.startsOn === day))
  const things = [
    ...meetings.map(({ id, intakeId, caseId, caseName, caseAddress, title, startsAt, place }) => ({
      key: intakeId ? `intake-${intakeId}` : `visit-${id}`,
      time: startsAt,
      what: intakeId ? `見${caseName || '新客'}` : `${caseName}・${title}`,
      place: place || caseAddress,
      to: intakeId ? `/intakes?open=${intakeId}` : caseVisitsPath(caseId),
    })),
    ...crews.map((crew) => ({
      key: `crew-${crew.id}`,
      time: '',
      what: `${crew.caseName}・${[crew.trade, crew.crewName].filter(Boolean).join(' ')}${crew.startsOn === day ? '進場' : '施工'}${crew.workHours ? `（可施工 ${crew.workHours}）` : ''}`,
      place: crew.caseAddress,
      to: schedulePath(crew.caseId, crew.id),
    })),
  ]
  const [first = null, ...rest] = things
  return { day, first, others: rest.map(({ key, time, what, to }) => ({ key, text: [time, what].filter(Boolean).join(' '), to })) }
}
