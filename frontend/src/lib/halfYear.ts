import type { WorkloadRow } from '../api/types.ts'
import { monthDay, monthName } from './dateText.ts'
import { addMonths, finishDay, rowKey, type NextCase } from './nextCase.ts'
import { addDays } from './schedule.ts'

export const shownMonths = 7

const quietDays = 28
const lateDesignDays = 14

export type Month = { start: string; end: string; label: string }

export type Span = { from: string; to: string; sure: boolean }

export type LoadRow = {
  key: string
  name: string
  kind: 'case' | 'lead' | 'trial'
  design: Span | null
  build: Span | null
  signedDesign?: boolean
  note: string
  undated?: boolean
  to: string
}

export type RunningMonth = Month & { design: number; build: number; withLeads: number }

export type Wishes = Record<string, string>

export function halfYearPath(row = ''): string {
  return `/schedule/half-year${row && `?lead=${row}`}`
}

export function leadPath(key: string): string {
  return `/intakes?open=${key.replace('intake-', '')}`
}

export function monthsFrom(today: string): Month[] {
  const first = `${today.slice(0, 7)}-01`
  return Array.from({ length: shownMonths }, (_, index) => {
    const start = addMonths(first, index)
    return { start, end: addDays(addMonths(first, index + 1), -1), label: monthName(start) }
  })
}

export function placeOf(day: string, months: Month[]): number {
  if (day < months[0].start) {
    return 0
  }
  const index = months.findIndex(({ end }) => day <= end)
  return index < 0 ? 1 : (index + (Number(day.slice(8)) - 1) / Number(months[index].end.slice(8))) / months.length
}

export type Bar = { left: number; width: number; startsBefore: boolean; endsAfter: boolean }

export function barOf({ from, to }: Pick<Span, 'from' | 'to'>, months: Month[]): Bar | null {
  const last = months[months.length - 1].end
  if (to < months[0].start || from > last || to < from) {
    return null
  }
  const left = placeOf(from, months)
  return { left, width: placeOf(addDays(to, 1), months) - left, startsBefore: from < months[0].start, endsAfter: to > last }
}

function monthEnd(month: string): string {
  return addDays(addMonths(`${month}-01`, 1), -1)
}

function builtFrom(from: string, weeks: number, sure = false): Span {
  return { from, to: finishDay({ startOn: from, weeks }), sure }
}

function knownBuild({ buildFrom, buildTo }: WorkloadRow, weeks: number, today: string): Span | null {
  if (buildFrom && buildTo) {
    return { from: buildFrom, to: buildTo < today ? today : buildTo, sure: true }
  }
  if (buildFrom) {
    const guessed = builtFrom(buildFrom, weeks)
    return guessed.to < today ? { ...guessed, to: today } : guessed
  }
  return null
}

function buildingRow(row: WorkloadRow, weeks: number, today: string): Pick<LoadRow, 'design' | 'build' | 'note' | 'undated'> {
  const build = knownBuild(row, weeks, today)
  if (!build) {
    return { design: null, build, note: '還沒填開工日', undated: true }
  }
  const late = row.buildTo && row.buildTo < today
  return { design: null, build, note: late ? `過了預計完工日 ${monthDay(row.buildTo ?? '')}` : build.sure ? `施工 ${spanText(build)}` : `${monthDay(build.from)} 開工，還沒填完工日` }
}

function designingRow(row: WorkloadRow, weeks: number, today: string): Pick<LoadRow, 'design' | 'build' | 'note'> {
  const from = row.designFrom || today
  const known = knownBuild(row, weeks, today)
  const late = row.designTo !== undefined && row.designTo !== '' && row.designTo < today
  const to = row.designTo && !late ? row.designTo : addDays(today, lateDesignDays)
  const design = { from, to: known && known.from <= to && known.from > from ? addDays(known.from, -1) : to, sure: Boolean(row.designTo) && !late }
  const build = known ?? builtFrom(addDays(design.to, 1), weeks)
  const designText = late ? `設計過了約定的 ${monthDay(row.designTo ?? '')}` : row.designTo ? `設計到 ${monthDay(row.designTo)}` : '還沒填設計哪天完成'
  return { design, build, note: `${designText}，施工${known ? ` ${spanText(known)}` : `先抓 ${weeks} 週`}` }
}

function leadRow(row: WorkloadRow, weeks: number, today: string, wish: string | undefined): Pick<LoadRow, 'design' | 'build' | 'note'> {
  if (wish === '') {
    return { design: null, build: null, note: '' }
  }
  if (wish) {
    const from = `${wish}-01` < today ? today : `${wish}-01`
    return { design: null, build: builtFrom(from, weeks), note: `${monthName(from)}開工的話，先抓 ${weeks} 週` }
  }
  if (row.buildFrom) {
    const build = knownBuild(row, weeks, today) ?? builtFrom(row.buildFrom, weeks)
    return { design: null, build: { ...build, sure: false }, note: `預計 ${spanText(build)}` }
  }
  if (row.finishMonth) {
    const from = addDays(monthEnd(row.finishMonth), 1 - weeks * 7)
    const month = `希望 ${monthName(`${row.finishMonth}-01`)}完工`
    return from < today
      ? { design: null, build: builtFrom(today, weeks), note: `${month}，現在開工也要到 ${monthDay(builtFrom(today, weeks).to)}` }
      : { design: null, build: builtFrom(from, weeks), note: `${month}，最晚 ${monthDay(from)} 開工` }
  }
  return { design: null, build: null, note: '' }
}

export function spanText({ from, to }: Pick<Span, 'from' | 'to'>): string {
  return `${monthDay(from)}–${monthDay(to)}`
}

export function wishedMonth(row: WorkloadRow, wishes: Wishes, weeks: number, today: string): string {
  return wishes[rowKey(row)] ?? leadRow(row, weeks, today, undefined).build?.from.slice(0, 7) ?? ''
}

export function loadRows(rows: WorkloadRow[], { weeks, today, wishes = {}, trial = null }: { weeks: number; today: string; wishes?: Wishes; trial?: NextCase | null }): LoadRow[] {
  const tried = trial?.on ? trial : null
  const placed = rows.map((row): LoadRow => {
    const key = rowKey(row)
    const name = row.name || '未命名的新客'
    const to = row.kind === 'intake' ? leadPath(key) : `/cases/${row.id}`
    if (tried?.row === key) {
      return { ...triedRow(tried), key, name, ...(row.stage === 'design' && { design: designingRow(row, weeks, today).design, signedDesign: true }) }
    }
    switch (row.stage) {
      case 'finished':
        return { key, name, kind: 'case', design: null, build: null, note: '做完了，等驗收', to }
      case 'build':
        return { key, name, kind: 'case', ...buildingRow(row, weeks, today), to: `${to}?tab=schedule` }
      case 'design':
        return { key, name, kind: 'case', ...designingRow(row, weeks, today), to }
      default:
        return { key, name, kind: 'lead', ...leadRow(row, weeks, today, wishes[key]), to: leadPath(key) }
    }
  })
  const listed = tried && placed.some(({ kind }) => kind === 'trial')
  return tried && !listed ? [triedRow(tried), ...placed] : placed
}

function triedRow(plan: NextCase): LoadRow {
  const build = builtFrom(plan.startOn, plan.weeks)
  return { key: 'trial', name: plan.name, kind: 'trial', design: null, build, note: `試算 ${spanText(build)}`, to: '/money/cash-flow' }
}

export function inOrder(rows: LoadRow[]): LoadRow[] {
  const groups: LoadRow['kind'][] = ['case', 'trial', 'lead']
  const startOf = ({ design, build }: LoadRow) => design?.from ?? build?.from ?? '9999'
  return rows.toSorted((a, b) => groups.indexOf(a.kind) - groups.indexOf(b.kind) || startOf(a).localeCompare(startOf(b)))
}

const covers = (span: Span | null, day: string) => span !== null && span.from <= day && span.to >= day

type DayCount = { on: string; design: number; build: number; leads: number }

function dayCounts(rows: LoadRow[], months: Month[], today: string): DayCount[] {
  const last = months[months.length - 1].end
  const days: DayCount[] = []
  for (let on = today; on <= last; on = addDays(on, 1)) {
    const busy = rows.map((row) => {
      if (covers(row.build, on)) {
        return row.kind === 'case' ? 'build' : 'maybe'
      }
      return covers(row.design, on) ? (row.kind === 'case' || row.signedDesign ? 'design' : 'maybe') : 'free'
    })
    const count = (kind: (typeof busy)[number]) => busy.filter((other) => other === kind).length
    days.push({ on, build: count('build'), design: count('design'), leads: count('maybe') })
  }
  return days
}

export function runningMonths(rows: LoadRow[], months: Month[], today: string): RunningMonth[] {
  const days = dayCounts(rows, months, today)
  return months.map((month) => {
    const within = days.filter(({ on }) => on >= month.start && on <= month.end)
    const peak = within.reduce((most, day) => (day.build + day.design > most.build + most.design ? day : most))
    return { ...month, build: peak.build, design: peak.design, withLeads: Math.max(...within.map(({ build, design, leads }) => build + design + leads)) }
  })
}

function partOfMonth(day: string): string {
  const date = Number(day.slice(8))
  return `${monthName(day)}${date === 1 ? '' : date <= 10 ? '上旬' : date <= 20 ? '中旬' : '下旬'}`
}

function monthsText(months: Month[]): string {
  const [first, last] = [months[0], months[months.length - 1]]
  return first === last ? first.label : `${first.label}到 ${last.label}`
}

function kindsText(months: RunningMonth[]): string {
  const [{ design, build }] = months
  return design > 0 && build > 0 && months.every((month) => month.build === build) ? `（施工 ${build}、設計 ${design}）` : ''
}

export type LoadStory = { headline: string; quiet: string; others: string }

export function loadStory(rows: LoadRow[], months: Month[], today: string): LoadStory {
  const running = runningMonths(rows, months, today)
  const total = ({ design, build }: Pick<RunningMonth, 'design' | 'build'>) => design + build
  const peak = Math.max(...running.map(total))
  const fullFrom = running.findIndex((month) => total(month) === peak)
  const easesAt = running.findIndex((month, index) => index > fullFrom && total(month) < peak)
  const fullMonths = running.slice(fullFrom, easesAt < 0 ? undefined : easesAt)
  const undated = rows.filter((row) => row.undated).length
  const most = running.reduce((top, month) => (month.withLeads > top.withLeads ? month : top))
  const tried = rows.find(({ kind }) => kind === 'trial')
  const leads = rows.some(({ kind, build }) => kind === 'lead' && build)
  const who = [tried && `試算的「${tried.name}」`, leads && '洽談中的'].filter(Boolean).join('和')
  const others = [
    who !== '' && most.withLeads > 0 && `${who}${leads ? '都接' : '接了'}的話，${most.label}同時 ${most.withLeads} 案。`,
    undated > 0 && `另有 ${undated} 案還沒填開工日，沒算進去。`,
  ]
  return {
    headline: peak === 0 ? '接下來半年還沒有排定的案子。' : `${monthsText(fullMonths)}最滿，同時 ${peak} 案${kindsText(fullMonths)}。`,
    quiet: peak === 0 ? '' : quietText(dayCounts(rows, months, today), peak),
    others: others.filter(Boolean).join(''),
  }
}

function quietText(days: DayCount[], peak: number): string {
  const calm = Math.floor(peak / 2)
  const isCalm = ({ design, build }: DayCount) => design + build <= calm
  const start = days.findIndex((_, index) => index + quietDays <= days.length && days.slice(index, index + quietDays).every(isCalm))
  if (start < 0) {
    return '這半年沒有比較空的月份。'
  }
  const left = Math.max(...days.slice(start, start + quietDays).map(({ design, build }) => design + build))
  const from = start === 0 ? '現在' : `${partOfMonth(days[start].on)}起`
  return `${from}比較空，${left === 0 ? '還沒有排定的案子' : `剩 ${left} 案`}。`
}
