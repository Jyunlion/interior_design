import type { DayBalance } from './cashPicture.ts'
import { monthDay } from './dateText.ts'
import { unbrokenMoney } from './format.ts'
import { finishDay, nextCaseItems, type NextCase } from './nextCase.ts'
import { addDays } from './schedule.ts'

export const startSearchDays = 120
const steadyDays = 7

export type StartAdvice = { text: string; startOn: string | null }

type Start = { on: string; low: number }

function lowestByStart(plan: NextCase, tried: DayBalance[]): Start[] {
  const today = tried[0].on
  const placeOf = new Map(tried.map(({ on }, index) => [on, index]))
  const added = (startOn: string) => {
    const nets = tried.map(() => 0)
    for (const { on, direction, amount } of nextCaseItems({ ...plan, startOn }, today)) {
      const place = placeOf.get(on)
      if (place !== undefined) {
        nets[place] += direction === 'in' ? amount : -amount
      }
    }
    let sum = 0
    return nets.map((net) => (sum += net))
  }
  const planned = added(plan.startOn)
  const others = tried.map(({ balance }, index) => balance - planned[index])
  const first = plan.notBefore !== null && plan.notBefore > today ? plan.notBefore : today
  return Array.from({ length: startSearchDays + 1 }, (_, index) => addDays(today, index))
    .filter((on) => on >= first)
    .map((on) => ({ on, low: Math.min(...added(on).map((sum, index) => sum + others[index])) }))
}

const daysApart = (a: string, b: string) => Math.abs(Date.parse(a) - Date.parse(b))

function runsAsGood(starts: Start[], least: number): Start[][] {
  const runs: Start[][] = []
  let open = false
  for (const start of starts) {
    if (start.low < least) {
      open = false
      continue
    }
    if (open) {
      runs[runs.length - 1].push(start)
    } else {
      runs.push([start])
    }
    open = true
  }
  return runs
}

const nearest = (starts: Start[], to: string) => starts.reduce((best, start) => (daysApart(start.on, to) < daysApart(best.on, to) ? start : best))

function lateFinish(plan: NextCase, startOn: string): string {
  const finish = finishDay({ ...plan, startOn }).slice(0, 7)
  return plan.finishMonth !== null && finish > plan.finishMonth ? `不過會做到 ${Number(finish.slice(5))} 月，比客人想要的 ${Number(plan.finishMonth.slice(5))} 月晚。` : ''
}

function runDays(run: Start[], lastSearched: string): string {
  const [first, last] = [run[0].on, run[run.length - 1].on]
  if (last === lastSearched && first !== last) {
    return `${monthDay(first)} 以後開工`
  }
  return first === last ? `${monthDay(first)} 開工` : `${monthDay(first)} 到 ${monthDay(last)} 開工`
}

export function startAdvice(plan: NextCase, without: DayBalance[], tried: DayBalance[], known: boolean): StartAdvice | null {
  const lowOf = (days: DayBalance[]) => Math.min(...days.map(({ balance }) => balance))
  const [was, now] = [lowOf(without), lowOf(tried)]
  const starts = now >= was ? [] : lowestByStart(plan, tried)
  if (starts.length === 0) {
    return null
  }
  const runs = runsAsGood(starts, was)
  if (runs.length > 0) {
    const last = runs[runs.length - 1]
    const lasting = last[last.length - 1].on === starts[starts.length - 1].on && last.length >= steadyDays
    const run = lasting ? last : runs.reduce((best, other) => (other.length > best.length ? other : best))
    const start = nearest(run, plan.startOn)
    const what = known && was < 0 ? '缺口' : '最低點'
    const same = run.every(({ low }) => low === was) ? '就和不接一樣' : was < 0 && known ? '不會比不接大' : '不會比不接低'
    return { text: `${runDays(run, starts[starts.length - 1].on)}，${what}${same}。${lateFinish(plan, start.on)}`, startOn: start.on }
  }
  const highest = Math.max(...starts.map(({ low }) => low))
  if (highest <= now) {
    return { text: '4 個月內換哪天開工，都不會比這天好。', startOn: null }
  }
  const best = nearest(starts.filter(({ low }) => low === highest), plan.startOn)
  const left = !known ? '最低點會高一點' : highest < 0 ? `會差得少一點，最多差 ${unbrokenMoney(-highest)}` : `就撐得住，最低剩 ${unbrokenMoney(highest)}`
  return { text: `${monthDay(best.on)} 開工${left}。${lateFinish(plan, best.on)}`, startOn: best.on }
}
