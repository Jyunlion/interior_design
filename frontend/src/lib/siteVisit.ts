import type { SiteVisit, SiteVisitCrew, SiteVisitMeasure } from '../api/types.ts'
import { crewIssuesAnchor } from './crewIssues.ts'
import { gapsText, itemSizesPath } from './itemSizes.ts'
import type { QuickDraft } from './quickDrafts.ts'
import { spotIdOf } from './photoSpots.ts'
import { formatDay, schedulePath } from './schedule.ts'
import { todoKey, type Ticks } from './siteVisitTicks.ts'
import { daysBetween, dueLabel } from './todos.ts'

export type ConcealedDraft = { itemId: number; name: string; photoIds: number[] }

export type LineAction = { kind: 'photo'; itemId: number } | { kind: 'link'; to: string; label: string }

export type VisitLine = { key: string; title: string; detail?: string; byHand: boolean; done: boolean; action?: LineAction }

export type VisitSection = { key: string; head?: string; urgent: boolean; lines: VisitLine[]; atFirst: number }

export type VisitGroupKind = 'shoot' | 'look' | 'ask' | 'measure' | 'do'

export type VisitGroup = { kind: VisitGroupKind; sections: VisitSection[] }

export const groupWords: Record<VisitGroupKind, { mark: string; name: string }> = {
  shoot: { mark: '拍', name: '要拍的' },
  look: { mark: '看', name: '要看的' },
  ask: { mark: '問', name: '師傅在問' },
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

function shootGroup({ caseId, visit, drafts }: Sources): VisitGroup {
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
  const shot = new Set(drafts.filter(({ kind, day }) => kind === 'spot' && day === visit.day).map(spotIdOf))
  const isShot = (spot: SiteVisit['spots'][number]) => spot.lastTakenOn === visit.day || shot.has(spot.id)
  const left = visit.spots.filter((spot) => !isShot(spot))
  const wanted = left.some(({ due }) => due)
  const spots: VisitSection = {
    key: 'spots',
    urgent: false,
    atFirst: allLines,
    lines:
      wanted || left.length < visit.spots.length
        ? [
            {
              key: 'spots',
              title: '同角度照片',
              detail: namesText((wanted ? left : visit.spots.filter(isShot)).map(({ name }) => name)),
              byHand: false,
              done: !wanted,
              action: { kind: 'link', to: `/cases/${caseId}/spots/${wanted ? 'shoot' : ''}`, label: wanted ? '拍' : '看' },
            },
          ]
        : [],
  }
  return { kind: 'shoot', sections: [...covered.sort((a, b) => a.coveredOn.localeCompare(b.coveredOn)), spots] }
}

const crewName = ({ trade, crewName: name }: Pick<SiteVisitCrew, 'trade' | 'crewName'>) => [trade, name].filter(Boolean).join(' ')

function lookGroup({ caseId, visit, ticks, drafts }: Sources): VisitGroup {
  const listed = new Set<string>()
  const tick = (key: string, line: Omit<VisitLine, 'key' | 'byHand' | 'done'>): VisitLine => ({ key, ...line, byHand: true, done: ticks[key] === true })
  const onSite = visit.crews
    .filter(({ entersOn }) => entersOn <= visit.day)
    .map((crew): VisitSection => {
      const fresh = crew.standards.map((standard, index) => ({ standard, index })).filter(({ standard }) => !listed.has(`${crew.trade}|${standard}`))
      fresh.forEach(({ standard }) => listed.add(`${crew.trade}|${standard}`))
      const lines = fresh.map(({ standard, index }) => tick(`look:${crew.id}:${index}`, { title: standard }))
      return { key: `crew:${crew.id}`, head: crewName(crew), urgent: false, atFirst: linesAtFirst, lines: lines.length > 0 ? lines : [tick(`look:${crew.id}`, { title: '照圖做了嗎，做到哪了' })] }
    })
  const coming = visit.crews
    .filter(({ entersOn }) => entersOn > visit.day)
    .map((crew) =>
      tick(`coming:${crew.id}`, {
        title: `${crew.trade}${dayWord(crew.entersOn, visit.day)}進場，場地好了嗎`,
        detail: crew.standards.length > 0 ? `先看：${crew.standards.slice(0, 2).join('、')}` : undefined,
        action: { kind: 'link', to: schedulePath(caseId, crew.id), label: '還缺什麼' },
      }),
    )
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

function askGroup({ caseId, visit, ticks }: Sources): VisitGroup {
  const lines = (waiting: boolean) =>
    visit.issues
      .filter((issue) => (issue.waiting && !issue.answered) === waiting)
      .map((issue): VisitLine => {
        const key = `ask:${issue.id}`
        return {
          key,
          title: issue.description,
          detail: `${crewName(issue)}${issue.answered ? '，回覆過了' : ''}`,
          byHand: !issue.answered,
          done: issue.answered === true || ticks[key] === true,
          action: { kind: 'link', to: `/cases/${caseId}?tab=schedule#${crewIssuesAnchor}`, label: issue.answered ? '看' : '回覆' },
        }
      })
  return {
    kind: 'ask',
    sections: [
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
  const items = visit.items.map(({ id, name, gaps }) => line(`item:${id}`, `${name}：${gapsText(gaps, { plan: 'keep' })}`, itemSizesPath(caseId), '填'))
  return { kind: 'measure', sections: [{ key: 'measures', urgent: false, atFirst: linesAtFirst, lines: [...rooms, ...items] }] }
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
  const groups = [shootGroup(mine), lookGroup(mine), askGroup(mine), measureGroup(mine), doGroup(mine)].map((group) => ({ ...group, sections: group.sections.filter(({ lines }) => lines.length > 0) }))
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
    const crews = visit.crews.filter(({ id }) => key === `crew:${id}` || lines.some((line) => line.key === `coming:${id}`))
    return key === 'coming' ? [`看過${crews.map(({ trade }) => trade).join('、')}進場前的場地`] : [`看過${crews[0]?.trade ?? ''}${lines[0].key === `look:${crews[0]?.id}` ? '的進度' : `：${lines.map(({ title }) => title).join('、')}`}`]
  })
  const shot = doneIn('shoot').map(({ key, lines }) => {
    const trade = visit.photos.find(({ assignmentId }) => key === `photos:${assignmentId}`)?.trade
    return trade ? `拍了${trade}封起來前的照片：${lines.map(({ title }) => title).join('、')}` : '拍了同角度照片'
  })
  return { lines: [...new Set([...looked, ...shot])], leftOut: doneIn('ask').length + doneIn('do').length > 0 }
}

export function readVisitLog(state: unknown): SiteVisitLog | null {
  const log = (state as { siteVisit?: Partial<SiteVisitLog> } | null)?.siteVisit
  return log && Array.isArray(log.lines) && log.lines.every((line) => typeof line === 'string') ? { lines: log.lines, leftOut: log.leftOut === true } : null
}
