import type { HomeItem, HomeTask } from './homeTasks.ts'
import { laterGroups, urgentTasks } from './homeTasks.ts'
import type { RoundList } from './taskRound.ts'

export type RoundStop = { to: string; keys: string[]; caseName: string; title: string; urgent: boolean }

export type RoundView =
  | { kind: 'next'; stop: RoundStop; left: number; done: boolean }
  | { kind: 'last' }
  | { kind: 'urgentDone'; stop: RoundStop; left: number }
  | { kind: 'finished'; skipped: number }

export type RoundPlace = { current: string[]; passed: ReadonlySet<string>; urgentOnly: boolean }

function inHomeOrder(tasks: HomeTask[]): HomeTask[] {
  return [...urgentTasks(tasks), ...laterGroups(tasks, []).flatMap(({ tasks: own }) => own)]
}

function titleFor({ title }: HomeItem, caseName: string): string {
  return caseName && title.startsWith(`${caseName}・`) ? title.slice(caseName.length + 1) : title
}

export function roundStops({ tasks, cases }: RoundList): RoundStop[] {
  const names = new Map(cases.map(({ id, name }) => [id, name]))
  const stops = new Map<string, RoundStop>()
  for (const { place, items } of inHomeOrder(tasks)) {
    for (const item of items.filter(({ to }) => to !== '/')) {
      const known = stops.get(item.to)
      if (known) {
        known.keys.push(item.key)
        continue
      }
      const caseName = names.get(item.caseId ?? 0) ?? ''
      stops.set(item.to, { to: item.to, keys: [item.key], caseName, title: titleFor(item, caseName), urgent: place === 'now' })
    }
  }
  return [...stops.values()]
}

export function roundView(list: RoundList, { current, passed, urgentOnly }: RoundPlace): RoundView {
  const stops = roundStops(list)
  const listed = new Set(stops.flatMap(({ keys }) => keys))
  const done = !current.some((key) => listed.has(key))
  const waiting = stops.filter(({ keys }) => !keys.every((key) => passed.has(key)))
  const own = urgentOnly ? waiting.filter(({ urgent }) => urgent) : waiting
  if (own.length > 0) {
    return { kind: 'next', stop: own[0], left: own.length + (done ? 0 : 1), done }
  }
  if (!done) {
    return { kind: 'last' }
  }
  const skipped = stops.filter(({ keys }) => keys.every((key) => passed.has(key))).length
  return skipped === 0 && waiting.length > 0 ? { kind: 'urgentDone', stop: waiting[0], left: waiting.length } : { kind: 'finished', skipped }
}
