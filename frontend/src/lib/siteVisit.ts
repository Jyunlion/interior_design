import type { SiteVisit, SiteVisitCrew, SiteVisitMeasure, SiteVisitQuestion } from '../api/types.ts'
import { gapsText } from './itemSizes.ts'
import type { QuickDraft } from './quickDrafts.ts'
import { photoCount } from './quickDrafts.ts'
import { spotIdOf } from './photoSpots.ts'
import { todoKey, type Ticks } from './siteVisitTicks.ts'
import { daysBetween, dueLabel } from './todos.ts'
import { formatDay } from './dateText.ts'
import { firstMeetingPath } from './agendaPath.ts'
import { schedulePath, itemSizesPath, crewIssuesAnchor } from './casePlaces.ts'
import { standardsPerTrade, whatToCheck, whatWasSeen } from './visitStandards.ts'

export type ShotOf = { itemId: number; trade?: string }

export type ConcealedDraft = ShotOf & { name: string; photoIds: number[] }

export type LineAction = ({ kind: 'photo' } & ShotOf) | { kind: 'link'; to: string; label: string }

export type VisitLine = { key: string; title: string; detail?: string; byHand: boolean; done: boolean; action?: LineAction }

export type VisitSection = { key: string; head?: string; urgent: boolean; lines: VisitLine[]; atFirst: number; offer?: { key: string; names: string[] }; more?: { to: string; label: string } }

export type VisitGroupKind = 'shoot' | 'look' | 'ask' | 'measure' | 'do'

export type VisitGroup = { kind: VisitGroupKind; sections: VisitSection[] }

export const groupWords: Record<VisitGroupKind, { mark: string; name: string }> = {
  shoot: { mark: '拍', name: '要拍的' },
  look: { mark: '看', name: '要看的' },
  ask: { mark: '問', name: '要問的' },
  measure: { mark: '量', name: '要量的' },
  do: { mark: '辦', name: '自己的待辦' },
}

const urgentFirst: VisitGroupKind[] = ['shoot', 'ask', 'look', 'measure', 'do']
const inOrder: VisitGroupKind[] = ['look', 'shoot', 'ask', 'measure', 'do']

const linesAtFirst = 3
const allLines = Number.MAX_SAFE_INTEGER
const namesInOneLine = 3
const coveredWithinDays = 1

type Sources = { caseId: number; visit: SiteVisit; ticks: Ticks; drafts: QuickDraft[] }

export function dayWord(day: string, today: string): string {
  const days = daysBetween(today, day)
  return days <= 0 ? '今天' : (['', '明天', '後天'][days] ?? formatDay(day))
}

function namesText(names: string[]): string {
  const rest = names.length - namesInOneLine
  return `${names.slice(0, namesInOneLine).join('、')}${rest > 0 ? `，還有 ${rest} 個` : ''}`
}

function coverText(trade: string, coveredBy: SiteVisit['photos'][number]['coveredBy'], urgent: boolean, today: string): string {
  if (!coveredBy) {
    return `${trade}封起來前`
  }
  const day = dayWord(coveredBy.entersOn, today)
  return urgent ? `${coveredBy.trade}${day}就蓋住${trade}` : `${trade}封起來前，${coveredBy.trade} ${day}進場`
}

const itemIdOf = ({ value }: QuickDraft) => (typeof value?.itemId === 'number' ? value.itemId : 0)

function spotText({ lastTakenOn, newTrade }: SiteVisit['spots'][number], today: string): string {
  if (lastTakenOn === '') {
    return '還沒拍過'
  }
  return `上次拍 ${formatDay(lastTakenOn)}，${newTrade ? `之後${newTrade}進場` : `已經 ${daysBetween(lastTakenOn, today)} 天`}`
}

function shootGroup({ caseId, visit, ticks, drafts }: Sources): VisitGroup {
  const sending = new Set(drafts.filter(({ kind }) => kind === 'concealed').map(itemIdOf))
  const covered = visit.photos.map(({ assignmentId, trade, coveredBy, items }): VisitSection & { coveredOn: string } => {
    const urgent = coveredBy !== null && daysBetween(visit.day, coveredBy.entersOn) <= coveredWithinDays
    return {
      key: `photos:${assignmentId}`,
      head: coverText(trade, coveredBy, urgent, visit.day),
      urgent,
      coveredOn: coveredBy?.entersOn ?? '9999',
      atFirst: urgent ? allLines : linesAtFirst,
      lines: items.map(({ id, name, takenToday }) => ({
        key: `photo:${id}`,
        title: name,
        detail: takenToday ? '拍好了' : sending.has(id) ? '拍好了，連上網路就存' : undefined,
        byHand: false,
        done: takenToday === true || sending.has(id),
        action: { kind: 'photo', itemId: id },
      })),
    }
  })
  const ideas = (visit.photoIdeas ?? []).map(({ trade, chosen, items }): VisitSection => {
    const key = `ideas:${trade}`
    const sentLater = new Set(drafts.filter(({ kind, day, value }) => kind === 'concealed' && day === visit.day && value?.trade === trade).map(({ value }) => value?.name))
    if (!chosen && !ticks[key] && sentLater.size === 0) {
      return { key, head: `${trade}可以拍`, urgent: false, atFirst: allLines, lines: [], offer: { key, names: items.map(({ name }) => name) } }
    }
    return {
      key,
      head: trade,
      urgent: false,
      atFirst: linesAtFirst,
      lines: items.map(({ name, takenToday }) => ({
        key: `${key}:${name}`,
        title: name,
        detail: takenToday ? '拍好了' : sentLater.has(name) ? '拍好了，連上網路就存' : undefined,
        byHand: false,
        done: takenToday === true || sentLater.has(name),
        action: { kind: 'photo', itemId: 0, trade },
      })),
    }
  })
  const logged = visit.progress?.takenToday === true || drafts.some((draft) => draft.kind === 'log' && draft.day === visit.day && photoCount(draft) > 0)
  const progress: VisitSection = {
    key: 'progress',
    urgent: false,
    atFirst: allLines,
    lines: visit.progress
      ? [{ key: 'progress', title: '今天的進度', detail: `${visit.progress.trades.join('、')}，存進日誌`, byHand: false, done: logged, action: { kind: 'link', to: `/cases/${caseId}/site-logs/new`, label: logged ? '再拍' : '拍' } }]
      : [],
  }
  const shot = new Set(drafts.filter(({ kind, day }) => kind === 'spot' && day === visit.day).map(spotIdOf))
  const isShot = (spot: SiteVisit['spots'][number]) => spot.lastTakenOn === visit.day || shot.has(spot.id)
  const due = visit.spots.filter((spot) => spot.due && !isShot(spot))
  const spots: VisitSection = {
    key: 'spots',
    head: '同一個角度再拍一張',
    urgent: false,
    atFirst: linesAtFirst,
    lines: [
      ...due.map((spot): VisitLine => ({ key: `spot:${spot.id}`, title: spot.name, detail: spotText(spot, visit.day), byHand: false, done: false, action: { kind: 'link', to: `/cases/${caseId}/spots/${spot.id}/shoot`, label: '拍' } })),
      ...visit.spots.filter(isShot).map(({ id, name }): VisitLine => ({ key: `spot:${id}`, title: name, detail: '拍好了', byHand: false, done: true, action: { kind: 'link', to: `/cases/${caseId}/spots/${id}`, label: '看' } })),
    ],
    more: due.length > 1 ? { to: `/cases/${caseId}/spots/shoot`, label: '一個接一個拍' } : undefined,
  }
  return { kind: 'shoot', sections: [...covered.sort((a, b) => a.coveredOn.localeCompare(b.coveredOn)), ...ideas, progress, spots] }
}

const crewName = ({ trade, crewName: name }: Pick<SiteVisitCrew, 'trade' | 'crewName'>) => [trade, name].filter(Boolean).join(' ')

function lookGroup({ caseId, visit, ticks, drafts }: Sources): VisitGroup {
  const listed = new Set<string>()
  const tick = (key: string, line: Omit<VisitLine, 'key' | 'byHand' | 'done'>): VisitLine => ({ key, ...line, byHand: true, done: ticks[key] === true })
  const onSite = visit.crews
    .filter(({ entersOn }) => entersOn <= visit.day)
    .map((crew): VisitSection => {
      const fresh = crew.standards
        .map((standard, index) => ({ standard: whatToCheck(standard), index }))
        .filter(({ standard }) => standard !== '' && !listed.has(`${crew.trade}|${standard}`))
        .slice(0, standardsPerTrade)
      fresh.forEach(({ standard }) => listed.add(`${crew.trade}|${standard}`))
      const lines = fresh.map(({ standard, index }) => tick(`look:${crew.id}:${index}`, { title: standard }))
      return { key: `crew:${crew.id}`, head: crewName(crew), urgent: false, atFirst: linesAtFirst, lines: lines.length > 0 ? lines : [tick(`look:${crew.id}`, { title: '照圖做了嗎，做到哪了' })] }
    })
  const coming = visit.crews
    .filter(({ entersOn }) => entersOn > visit.day)
    .map((crew) => {
      const checks = crew.standards.map(whatToCheck).filter(Boolean)
      return tick(`coming:${crew.id}`, {
        title: `${crew.trade}${dayWord(crew.entersOn, visit.day)}進場，場地好了嗎`,
        detail: checks.length > 0 ? `先看：${checks.slice(0, 2).join('、')}` : undefined,
        action: { kind: 'link', to: schedulePath(caseId, crew.id), label: '還缺什麼' },
      })
    })
  const answered = new Set(drafts.filter(({ kind }) => kind === 'recheck').map(itemIdOf))
  const defects = visit.defects.filter(({ id }) => !answered.has(id))
  const recheck: VisitLine[] =
    defects.length > 0
      ? [
          {
            key: 'recheck',
            title: `複驗 ${defects.length} 項師傅說改好的`,
            detail: namesText(defects.map(({ location, description }) => [location, description].filter(Boolean).join(' '))),
            byHand: false,
            done: false,
            action: { kind: 'link', to: `/cases/${caseId}/walk/recheck`, label: '複驗' },
          },
        ]
      : []
  return {
    kind: 'look',
    sections: [...onSite, { key: 'recheck', urgent: false, atFirst: allLines, lines: recheck }, { key: 'coming', head: '快要進場的', urgent: false, atFirst: linesAtFirst, lines: coming }],
  }
}

const firstMeetingKey = 'first-meeting'

function firstMeetingLine(caseId: number, { met, questionsLeft }: NonNullable<SiteVisit['newCase']>): VisitLine {
  const done = met || questionsLeft === 0
  return {
    key: firstMeetingKey,
    title: '第一次見面要問的',
    detail: done ? '問過了' : `還有 ${questionsLeft} 題：預算、幾個人住、何時搬…`,
    byHand: false,
    done,
    action: { kind: 'link', to: `${firstMeetingPath(caseId)}?from=visit`, label: done ? '看' : '問' },
  }
}

function answeredText({ answered, fixState, fixTrade }: SiteVisitQuestion): string {
  if (fixState === 'reported') {
    return `，${fixTrade}說改好了，看過再確認`
  }
  if (fixState) {
    return `，等${fixTrade}回來改`
  }
  return answered ? '，回覆過了' : ''
}

function askGroup({ caseId, visit, ticks }: Sources): VisitGroup {
  const lines = (waiting: boolean) =>
    visit.issues
      .filter((issue) => (issue.waiting && !issue.answered) === waiting)
      .map((issue): VisitLine => {
        const key = `ask:${issue.id}`
        return {
          key,
          title: issue.description,
          detail: `${crewName(issue)}${answeredText(issue)}`,
          byHand: !issue.answered,
          done: (issue.answered === true && issue.fixState !== 'reported') || ticks[key] === true,
          action: { kind: 'link', to: `/cases/${caseId}?tab=schedule#${crewIssuesAnchor}`, label: issue.answered ? '看' : '回覆' },
        }
      })
  return {
    kind: 'ask',
    sections: [
      { key: firstMeetingKey, urgent: false, atFirst: allLines, lines: visit.newCase ? [firstMeetingLine(caseId, visit.newCase)] : [] },
      { key: 'waiting', head: '停下來等你決定', urgent: true, atFirst: allLines, lines: lines(true) },
      { key: 'issues', urgent: false, atFirst: linesAtFirst, lines: lines(false) },
    ],
  }
}

const openingNames = { window: '窗', door: '門', ceiling: '天花' }
const sideNames = { width: '寬', height: '高' }

function measureText({ space, gaps }: SiteVisitMeasure): string {
  return `${space}：${gaps.map(({ of, side }) => openingNames[of] + sideNames[side]).join('、')}`
}

function measureGroup({ caseId, visit }: Sources): VisitGroup {
  const line = (key: string, title: string, to: string, label: string): VisitLine => ({ key, title, byHand: false, done: false, action: { kind: 'link', to, label } })
  const rooms = visit.measures.map((measure) => line(`measure:${measure.space}`, measureText(measure), `/cases/${caseId}/measurements`, '填'))
  const site: VisitLine[] = visit.newCase
    ? [
        {
          ...line('measure', '丈量現場', `/cases/${caseId}/measurements`, visit.newCase.measuredSpaces > 0 ? '看' : '量'),
          detail: visit.newCase.measuredSpaces > 0 ? `量了 ${visit.newCase.measuredSpaces} 個空間` : '每個空間的長、寬、高，還有門窗',
          done: visit.newCase.measuredSpaces > 0,
        },
      ]
    : []
  const items = visit.items.map(({ id, name, gaps }) => line(`item:${id}`, `${name}：${gapsText(gaps, { plan: 'keep' })}`, itemSizesPath(caseId), '填'))
  return { kind: 'measure', sections: [{ key: 'measures', urgent: false, atFirst: linesAtFirst, lines: [...site, ...rooms, ...items] }] }
}

function doGroup({ visit, ticks, drafts }: Sources): VisitGroup {
  const waiting = drafts
    .filter(({ kind, value }) => kind === 'todo' && typeof value?.title === 'string')
    .map((draft): VisitLine => ({ key: `waiting:${draft.id}`, title: String(draft.value?.title), detail: '連上網路就存', byHand: false, done: false }))
  const todos = visit.todos.map(({ id, title, dueOn, done }): VisitLine => {
    const due = dueLabel(dueOn, visit.day)
    return { key: todoKey(id), title, detail: done || due === '今天' ? undefined : due || undefined, byHand: true, done: ticks[todoKey(id)] ?? done }
  })
  const dated = visit.todos.filter(({ dueOn, done }) => dueOn !== '' || done).length
  return { kind: 'do', sections: [{ key: 'todos', urgent: false, atFirst: Math.max(waiting.length + dated, linesAtFirst), lines: [...waiting.reverse(), ...todos] }] }
}

export function visitGroups(sources: Sources): VisitGroup[] {
  const mine = { ...sources, drafts: sources.drafts.filter(({ caseId }) => caseId === sources.caseId) }
  const groups = [shootGroup(mine), lookGroup(mine), askGroup(mine), measureGroup(mine), doGroup(mine)].map((group) => ({ ...group, sections: group.sections.filter(({ lines, offer }) => lines.length > 0 || offer) }))
  const isUrgent = ({ sections }: VisitGroup) => sections.some(({ urgent }) => urgent)
  const pick = (order: VisitGroupKind[], urgent: boolean) => order.flatMap((kind) => groups.filter((group) => group.kind === kind && group.sections.length > 0 && isUrgent(group) === urgent))
  return [...pick(urgentFirst, true), ...pick(inOrder, false)]
}

export function shownLines({ lines, atFirst }: VisitSection): VisitLine[] {
  return lines.length <= atFirst + 1 ? lines : lines.slice(0, atFirst)
}

export function openLines(groups: VisitGroup[]): VisitLine[] {
  return groups.flatMap(({ sections }) => sections.flatMap((section) => shownLines(section).filter(({ done }) => !done)))
}

export function foldedOpen(groups: VisitGroup[]): number {
  return groups.flatMap(({ sections }) => sections.flatMap(({ lines }) => lines.filter(({ done }) => !done))).length - openLines(groups).length
}

export function stillUncovered({ visit, ...sources }: Sources): { names: string[]; by: string } | null {
  const [shoot] = visitGroups({ ...sources, visit }).filter(({ kind }) => kind === 'shoot')
  const missing = visit.photos.flatMap(({ assignmentId, coveredBy }) => {
    const section = shoot?.sections.find(({ key, urgent }) => urgent && key === `photos:${assignmentId}`)
    const names = section?.lines.filter(({ done }) => !done).map(({ title }) => title) ?? []
    return coveredBy && names.length > 0 ? [{ names, by: coveredBy }] : []
  })
  const first = missing.sort((a, b) => a.by.entersOn.localeCompare(b.by.entersOn))[0]
  return first ? { names: missing.flatMap(({ names }) => names), by: `${first.by.trade}${dayWord(first.by.entersOn, visit.day)}` } : null
}

export type SiteVisitLog = { lines: string[]; leftOut: boolean }

export function visitLog(sources: Sources): SiteVisitLog {
  const groups = visitGroups(sources)
  const doneIn = (wanted: VisitGroupKind) => groups.filter(({ kind }) => kind === wanted).flatMap(({ sections }) => sections.map((section) => ({ ...section, lines: section.lines.filter(({ done }) => done) }))).filter(({ lines }) => lines.length > 0)
  const { visit } = sources
  const looked = doneIn('look').flatMap(({ key, lines }) => {
    if (key === 'coming') {
      return [`看了${visit.crews.filter(({ id }) => lines.some((line) => line.key === `coming:${id}`)).map(({ trade }) => trade).join('、')}進場前的場地`]
    }
    const crew = visit.crews.find(({ id }) => key === `crew:${id}`)
    const seen = lines.filter((line) => line.key !== `look:${crew?.id}`).flatMap(({ title }) => whatWasSeen(title) || [])
    return [`看了${crew?.trade ?? ''}${seen.length > 0 ? `：${seen.join('、')}` : '的進度'}`]
  })
  const shot = doneIn('shoot').flatMap(({ key, lines }) => {
    const names = lines.map(({ title }) => title).join('、')
    const concealed = visit.photos.find(({ assignmentId }) => key === `photos:${assignmentId}`)
    const idea = visit.photoIdeas?.find(({ trade }) => key === `ideas:${trade}`)
    if (key === 'progress') {
      return []
    }
    return concealed ? [`拍了${concealed.trade}封起來前的照片：${names}`] : idea ? [`拍了${idea.trade}的照片：${names}`] : [`從同一個角度拍了${names}`]
  })
  const said = [...new Set([...looked, ...shot])]
  return { lines: said.map((line, index) => `${index === 0 ? '今天到工地' : '也'}${line}。`), leftOut: [...doneIn('ask').filter(({ key }) => key !== firstMeetingKey), ...doneIn('do')].length > 0 }
}

export function readVisitLog(state: unknown): SiteVisitLog | null {
  const log = (state as { siteVisit?: Partial<SiteVisitLog> } | null)?.siteVisit
  return log && Array.isArray(log.lines) && log.lines.every((line) => typeof line === 'string') ? { lines: log.lines, leftOut: log.leftOut === true } : null
}
