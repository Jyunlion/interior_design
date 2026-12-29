import type { Appointment, ClientTodo, CrewAssignment, OffDay, ProgressStage, SiteLog, WeeklyPhotoChoice, WeeklyReportPhoto, WeeklyReportText, WorkCalendar } from '../api/types.ts'
import { appointmentWhen } from './appointments.ts'
import { stillOn } from './appointmentDays.ts'
import { awaitsReply, clientTodoEntries, isOptional, stepFor } from './clientTodoList.ts'
import { finishCountdown } from './homeProgress.ts'
import { designStageLabels, inDesign, plannedStart, stageDates } from './progressStage.ts'
import { plainSiteText, tradeWork } from './siteTerms.ts'
import { stopDaysFromLogs } from './stopDays.ts'
import { datesBetween, isWeekdayReason, offDaysBetween } from './workCalendar.ts'
import { isMoneyTodo, moreAsksLine } from './weeklyReport.ts'
import { formatDay, addDays } from './dateText.ts'

export const maxReportPhotos = 6
export const maxCaptionLength = 30
export const maxWordsLength = 80
export const maxProgressLength = 120
export const maxLinesLength = 600

const draftPhotos = 3
const maxLines = 4
const maxAsks = 5
const comingDays = 7

export type ReportCase = { finishOn?: string; acceptedAt?: string | null; stage?: ProgressStage | null; designStage?: unknown; workCalendar?: WorkCalendar }

export type WeekFacts = {
  caseData: ReportCase
  logs: SiteLog[]
  assignments: CrewAssignment[]
  todos: ClientTodo[]
  appointments: Appointment[]
  from: string
  to: string
}

const money = /NT\$|\d\s*[元萬]|[加扣退付請收匯]款|追加|減帳|加價|報價|訂金|尾款|費用|金額|發票/
const goodNews = /(?:沒有|無|不|未)(?:再)?(?:漏水|破損|刮傷|裂縫|空心|問題|異常)/g
const blame = /沒來|沒到|遲到|放鳥|缺工|做錯|裝錯|貼錯|弄錯|重做|重貼|敲掉重|打掉重|返工|缺失|瑕疵|破損|破掉|撞壞|弄壞|刮傷|裂縫|裂開|空心|歪|漏水|滲水|不平|投訴|抗議|吵|罵|罰|鄰居|責任|師傅.{0,6}(?:忘|沒)/

export function fitForStory(text: string): boolean {
  return !money.test(text) && !blame.test(text.replaceAll(goodNews, ''))
}

function logsBetween(logs: SiteLog[], from: string, to: string): SiteLog[] {
  return logs.filter((log) => !log.fromIntake && !log.onlyMe && from <= log.logDate && log.logDate <= to).sort((a, b) => a.logDate.localeCompare(b.logDate) || a.id - b.id)
}

function sentences(log: SiteLog): string[] {
  return log.summary
    .split(/[\n。；;]/)
    .map((text) => text.replace(/^[\s・\-•*]+|[\s，,、]+$/g, ''))
    .filter((text) => text !== '' && fitForStory(text))
}

function workDone(logs: SiteLog[]): string[] {
  const told = logs.filter((log) => !log.stopReason).flatMap((log, day) => sentences(log).map((text, rank) => ({ text, rank, day })))
  const once = told.filter(({ text }, index) => told.findIndex((other) => other.text === text) === index)
  const kept = new Set(once.toSorted((a, b) => a.rank - b.rank || b.day - a.day).slice(0, maxLines))
  return plainSiteText(once.filter((line) => kept.has(line)).map(({ text }) => text))
}

const pauses = { weather: '因為天候沒有施工', material: '在等材料進場', client_change: '沒有施工', other: '沒有施工' } as const

function pausesOf(logs: SiteLog[]): string[] {
  const counts = new Map<string, number>()
  for (const { reason } of stopDaysFromLogs(logs)) {
    counts.set(pauses[reason], (counts.get(pauses[reason]) ?? 0) + 1)
  }
  return [...counts].map(([text, days]) => `${days} 天${text}`)
}

function holidays(calendar: WorkCalendar | undefined, from: string, to: string): OffDay[] {
  return offDaysBetween(calendar, from, to).filter(({ reason }) => !isWeekdayReason(reason))
}

function tradesOn({ assignments }: WeekFacts, from: string, to: string): string[] {
  return [...new Set(assignments.filter((visit) => visit.startsOn <= to && visit.endsOn >= from).map((visit) => visit.trade))]
}

type Situation = 'design' | 'before' | 'holiday' | 'waiting' | 'finished' | 'site'

function situation(facts: WeekFacts, logs: SiteLog[]): Situation {
  const { caseData, from, to } = facts
  const { stage } = caseData
  if (logs.some((log) => !log.stopReason)) {
    return 'site'
  }
  if (stage ? inDesign(stage) : caseData.designStage) {
    return 'design'
  }
  if (stage?.phase === 'not_started') {
    return 'before'
  }
  if (caseData.acceptedAt || stage?.phase === 'finished' || stage?.phase === 'accepted') {
    return 'finished'
  }
  if (holidays(caseData.workCalendar, from, to).length > 0 && datesBetween(from, to).length === offDaysBetween(caseData.workCalendar, from, to).length) {
    return 'holiday'
  }
  return tradesOn(facts, from, to).length > 0 ? 'site' : 'waiting'
}

function quietWeek(facts: WeekFacts, now: Situation): string[] {
  const { caseData, from, to } = facts
  const { stage } = caseData
  switch (now) {
    case 'design':
      return stage && inDesign(stage) ? [`設計進行到「${designStageLabels[stage.design]}」`] : []
    case 'before':
      return ['安排工班和材料，準備開工']
    case 'finished':
      return ['工程都做完了，準備驗收']
    case 'holiday':
      return [`${holidays(caseData.workCalendar, from, to)[0].reason}放假，工地休息`]
    case 'site':
      return tradesOn(facts, from, to).slice(0, 2).map((trade) => `${trade}進行中`)
    default:
      return ['工地沒有安排施工，等下一個工班進場']
  }
}

function doneText(facts: WeekFacts, logs: SiteLog[], now: Situation): string {
  const work = workDone(logs)
  const paused = pausesOf(logs)
  return (work.length > 0 || paused.length > 0 ? [...work, ...paused] : quietWeek(facts, now)).join('\n')
}

function progressText({ caseData, assignments, to }: WeekFacts): string {
  const { stage, finishOn, acceptedAt } = caseData
  if (!stage || acceptedAt) {
    return ''
  }
  if (stage.phase === 'not_started') {
    return plannedStart(stageDates(stage) ?? stage)
  }
  const percent = stage.phase === 'working' && stage.percent ? `整體約完成 ${stage.percent}%` : ''
  const onTime = finishOn && finishCountdown({ stage, schedule: assignments, finishChanges: [], finishOn, acceptedAt }, to)
  return [percent, onTime && `預計 ${formatDay(finishOn)}完工`].filter(Boolean).join('，')
}

function entryLine({ trade, startsOn }: CrewAssignment): string {
  const work = tradeWork(trade)
  return `${formatDay(startsOn)} ${trade}進場${work ? `，${work}` : ''}`
}

function comingText({ caseData, assignments, appointments, to }: WeekFacts, now: Situation): string {
  const onSite = now !== 'design' && now !== 'before'
  const until = addDays(to, comingDays)
  const [tomorrow, ahead] = [addDays(to, 1), assignments.filter((visit) => visit.endsOn > to).toSorted((a, b) => a.startsOn.localeCompare(b.startsOn) || a.id - b.id)]
  const going = [...new Set(ahead.filter((visit) => visit.startsOn <= to).map((visit) => visit.trade))]
  const entering = ahead.filter((visit) => visit.startsOn > to && !going.includes(visit.trade)).filter((visit, index, all) => all.findIndex((other) => other.trade === visit.trade) === index)
  const soon = entering.filter((visit) => visit.startsOn <= until)
  const meetings = stillOn(appointments).filter((appointment) => !awaitsReply(appointment) && tomorrow <= appointment.startsOn && appointment.startsOn <= until)
  const lines = [
    ...(going.length > 0 ? [`${going.slice(0, 3).join('、')}繼續做`] : []),
    ...soon.slice(0, 3).map(entryLine),
    ...(going.length === 0 && soon.length === 0 ? entering.slice(0, 1).map(entryLine) : []),
    ...meetings.map((appointment) => `${appointmentWhen(appointment)} ${appointment.title}`),
    ...(onSite ? holidays(caseData.workCalendar, tomorrow, until) : []).slice(0, 2).map(({ date, reason }) => `${formatDay(date)}${reason}，工地休息`),
  ]
  return lines.join('\n')
}

function asksText({ todos, appointments, to }: WeekFacts): string {
  const entries = clientTodoEntries(todos.filter((todo) => !isMoneyTodo(todo)), appointments, [], to).filter((entry) => !isOptional(entry))
  const shown = entries.length > maxAsks ? entries.slice(0, maxAsks - 1) : entries
  const lines = shown.map((entry) => {
    const { title, detail } = stepFor(entry, to)
    return entry.type === 'todo' && entry.todo.kind === 'task' ? detail : detail ? `${title}：${detail}` : title
  })
  return [...lines, ...(shown.length < entries.length ? [moreAsksLine(entries.length - shown.length)] : [])].join('\n')
}

const tradeWords: { trade: RegExp; words: string }[] = [
  { trade: /油漆|塗料/, words: '牆面開始有顏色，光線走進來的感覺都不一樣了' },
  { trade: /系統|櫥櫃|廚具/, words: '櫃子一個一個站好，可以開始想東西要收在哪裡' },
  { trade: /木作|木工/, words: '天花板和櫃子有了形狀，開始看得出家的樣子' },
  { trade: /磁磚|泥作|石材/, words: '一片一片貼上去，家的顏色慢慢出來了' },
  { trade: /地板/, words: '地板鋪好，走進來就有家的感覺' },
  { trade: /水電|空調|冷氣/, words: '牆裡的管線最看不見，也最值得慢慢做好' },
  { trade: /窗|玻璃/, words: '換上新的窗，外面的風景也跟著變乾淨' },
  { trade: /燈/, words: '燈亮起來的那一刻，家就醒了' },
  { trade: /拆除/, words: '舊的樣子退場了，新家從這裡開始' },
  { trade: /清潔/, words: '最後一次打掃，把乾淨的家交給您' },
]

const quietWords: Record<Situation, string[]> = {
  design: ['圖面多想一點，住進去就少改一點', '每一次討論，都讓這個家更像您'],
  before: ['開工前把事情準備好，進場才會順'],
  holiday: ['工地休息，也祝您假期愉快'],
  waiting: ['慢一點沒關係，等對的材料、對的人來做'],
  finished: ['就快把家交給您了，驗收那天我們一起慢慢看'],
  site: ['這週也往前了一步，謝謝您的信任'],
}

export function wordChoices(facts: WeekFacts): string[] {
  const logs = logsBetween(facts.logs, facts.from, facts.to)
  const now = situation(facts, logs)
  const trades = [...tradesOn(facts, facts.from, facts.to), ...logs.map((log) => log.summary)].join(' ')
  const ofTrades = now === 'site' ? tradeWords.filter(({ trade }) => trade.test(trades)).map(({ words }) => words) : []
  return [...ofTrades, ...quietWords[now]]
}

export function weeklyDraft(facts: WeekFacts): WeeklyReportText {
  const logs = logsBetween(facts.logs, facts.from, facts.to)
  const now = situation(facts, logs)
  return {
    words: wordChoices(facts)[0],
    done: doneText(facts, logs, now).slice(0, maxLinesLength),
    progress: progressText(facts).slice(0, maxProgressLength),
    coming: comingText(facts, now).slice(0, maxLinesLength),
    asks: asksText(facts).slice(0, maxLinesLength),
  }
}

export function photoFor(choice: WeeklyPhotoChoice, compared: boolean): WeeklyReportPhoto {
  const { photoId, takenOn, spot = '', beforePhotoId, beforeTakenOn } = choice
  return { photoId, takenOn, caption: spot, ...(compared && beforePhotoId ? { beforePhotoId, beforeTakenOn } : {}) }
}

export function draftPhotosOf(choices: WeeklyPhotoChoice[], logs: SiteLog[], from: string, to: string): WeeklyReportPhoto[] {
  const told = new Set(logs.filter((log) => !fitForStory(log.summary)).flatMap((log) => log.photoIds))
  const week = choices.filter(({ photoId, takenOn }) => from <= takenOn && takenOn <= to && !told.has(photoId))
  const pair = week.find((choice) => choice.beforePhotoId)
  const picked: WeeklyPhotoChoice[] = pair ? [pair] : []
  const add = (choice: WeeklyPhotoChoice, fresh: boolean) => {
    const seen = picked.some((other) => other.photoId === choice.photoId || (choice.spot && other.spot === choice.spot) || (fresh && other.takenOn === choice.takenOn))
    if (picked.length < draftPhotos && !seen) {
      picked.push(choice)
    }
  }
  const saved = week.filter((choice) => choice.saved)
  saved.forEach((choice) => add(choice, false))
  week.forEach((choice) => add(choice, true))
  week.forEach((choice) => add(choice, false))
  const rest = picked.filter((choice) => choice !== pair).sort((a, b) => a.takenOn.localeCompare(b.takenOn) || a.photoId - b.photoId)
  return [...(pair ? [photoFor(pair, true)] : []), ...rest.map((choice) => photoFor(choice, false))]
}

export function reportInput({ words, done, progress, coming, asks, photos }: WeeklyReportText & { photos: WeeklyReportPhoto[] }) {
  return { words, done, progress, coming, asks, photos: photos.map(({ photoId, beforePhotoId = 0, caption = '' }) => ({ photoId, beforePhotoId, caption })) }
}
