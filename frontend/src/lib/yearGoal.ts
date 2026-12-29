import type { UsualCaseSource, YearCase, YearCaseUnsure, YearGoal } from '../api/types.ts'
import { caseMarginPath, caseFormPath } from './casePlaces.ts'
import { fullDate, monthDay } from './dateText.ts'
import { unfinishedCostsText } from './expenses.ts'
import { formatAmount } from './format.ts'
import { finishDay, type NextCase } from './nextCase.ts'

export const yearGoalPath = '/money/goal'

const wan = 10_000
const wholeWanFrom = 100_000
const taxPercent = 5
const mostBoxes = 12

export function aboutAmount(amount: number): number {
  const step = Math.abs(amount) >= wholeWanFrom ? wan : wan / 10
  return Math.round(amount / step) * step + 0
}

export function wanText(amount: number): string {
  const rounded = aboutAmount(amount)
  return rounded === 0 ? '0' : `${rounded < 0 ? '−' : ''}${formatAmount(Math.floor(Math.abs(rounded) / wan))}${tenths(rounded)}\u00a0萬`
}

function tenths(rounded: number): string {
  const rest = (Math.abs(rounded) % wan) / (wan / 10)
  return rest > 0 ? `.${rest}` : ''
}

export function isAtMost({ done, inHand, unsure }: Pick<YearGoal, 'done' | 'inHand' | 'unsure'>): boolean {
  return unsure.length === 0 && !stillMissesCosts(done) && inHand.some(({ atMost }) => atMost)
}

export function stillMissesCosts(done: YearCase[]): boolean {
  return done.some(({ costsIncomplete }) => costsIncomplete)
}

export type Missing = { amount: number; cases: number | null }

export function missingTo(goal: number, reach: number, usual: YearGoal['usual']): Missing {
  const amount = aboutAmount(goal) - aboutAmount(reach)
  return { amount, cases: amount > 0 && usual.profit > 0 ? Math.ceil(amount / usual.profit) : null }
}

export function newCaseIsLate({ newCaseFinishOn, year }: Pick<YearGoal, 'newCaseFinishOn' | 'year'>): boolean {
  return newCaseFinishOn.slice(0, 4) > year
}

export type YearStory = { clauses: string[]; notes: string[] }

export function yearStory(year: YearGoal): YearStory {
  const missing = missingTo(year.goal, year.byYearEnd, year.usual)
  return { clauses: [earnedText(year), reachText(year), ...goalText(year, missing)].filter(Boolean), notes: missingNotes(year, missing) }
}

function untouched({ done, designFees, studioCostsPaid }: YearGoal): boolean {
  return done.length === 0 && designFees.received === 0 && studioCostsPaid === 0
}

function earnedText(year: YearGoal): string {
  if (untouched(year)) {
    return year.unsure.some(({ completed }) => completed) ? '今年做完的案子還看不準' : '今年還沒有做完的案子'
  }
  return year.earned < 0 ? `今年到現在還差 ${wanText(-year.earned)}才打平` : `${stillMissesCosts(year.done) ? '今年到現在大約留下' : '今年已經留下'} ${wanText(year.earned)}`
}

function reachText(year: YearGoal): string {
  const { byYearEnd, inHand, designFees, studioCostsAhead } = year
  const short = `還${isAtMost(year) ? '至少' : ''}差 ${wanText(-byYearEnd)}才打平`
  if (inHand.length > 0 || designFees.asked > 0) {
    return `手上的案子做完${byYearEnd < 0 ? short : `${isAtMost(year) ? '最多' : '大概'}到 ${wanText(byYearEnd)}`}`
  }
  return studioCostsAhead > 0 ? `年底前的開銷付完${byYearEnd < 0 ? short : `剩 ${wanText(byYearEnd)}`}` : ''
}

function goalText(year: YearGoal, { amount, cases }: Missing): string[] {
  if (year.goal === 0) {
    return []
  }
  if (amount > 0) {
    return [`離目標${isAtMost(year) ? '至少' : ''}還差 ${wanText(amount)}`, cases !== null && !newCaseIsLate(year) ? `大約再 ${cases} 案` : '']
  }
  if (year.earned >= year.goal && year.byYearEnd >= year.goal) {
    return ['目標已經達到了']
  }
  return [`${isAtMost(year) ? '順利的話' : ''}${amount === 0 ? '剛好到目標' : `會超過目標 ${wanText(-amount)}`}`]
}

function missingNotes(year: YearGoal, { amount, cases }: Missing): string[] {
  if (year.goal === 0 || amount <= 0) {
    return []
  }
  if (cases === null) {
    return [year.usual.cases === 0 ? '做完的案子還不夠多，算不出大約還要幾案。' : '最近的案子沒有賺錢，算不出大約還要幾案。']
  }
  const usual = `照你最近${year.usual.finished ? '做完' : '做完和簽下'}的 ${year.usual.cases} 案，一案大概賺 ${wanText(year.usual.profit)}`
  return newCaseIsLate(year)
    ? [`${usual}，還差的大約是 ${cases} 案。`, `不過現在才接的案子，照平常 ${year.newCaseWeeks} 週要做到 ${fullDate(year.newCaseFinishOn)}，會算明年的。`]
    : [`${usual}。`]
}

export type YearPicture = { solid: number; ahead: number; toPay: number; gap: number; boxes: number[]; goalAt: number | null }

export function yearPicture({ earned, byYearEnd, goal, usual }: Pick<YearGoal, 'earned' | 'byYearEnd' | 'goal' | 'usual'>): YearPicture | null {
  const from = Math.max(0, earned)
  const reach = Math.max(0, byYearEnd)
  const whole = Math.max(from, reach, goal)
  if (whole === 0) {
    return null
  }
  const share = (amount: number) => (amount * 100) / whole
  const left = Math.max(0, goal - Math.max(from, reach))
  const { cases } = missingTo(goal, byYearEnd, usual)
  const single = left === 0 ? [] : [100]
  const boxes = left > 0 && cases !== null && cases <= mostBoxes && byYearEnd >= 0 && reach >= from ? Array.from({ length: cases }, (_, index) => Math.min(100, (usual.profit * 100) / left, Math.max(0, 100 - (index * usual.profit * 100) / left))).filter((size) => size > 0) : single
  return { solid: share(Math.min(from, reach)), ahead: share(Math.max(0, reach - from)), toPay: share(Math.max(0, from - reach)), gap: share(left), boxes, goalAt: goal > 0 ? share(goal) : null }
}

export function pictureText(year: YearGoal): string {
  const { clauses } = yearStory(year)
  return year.goal > 0 ? `目標 ${wanText(year.goal)}。${clauses.join('，')}` : clauses.join('，')
}

const unsureReasons: Record<YearCaseUnsure, string> = {
  few_expenses: `驗收了，但${unfinishedCostsText}`,
  no_costs: '簽了，但還沒有成本',
  no_finish: '沒填預計完工日，不知道算不算今年',
  no_acceptance: '封存時沒有驗收，不知道算哪一年',
  no_quote: '驗收了，但沒有簽過的報價',
}

export function unsureText({ unsure }: YearCase): string {
  return unsure ? unsureReasons[unsure] : ''
}

export function yearCaseLink({ caseId, completed, unsure }: YearCase): string {
  switch (unsure) {
    case 'few_expenses':
      return `/cases/${caseId}?tab=expenses`
    case 'no_finish':
      return caseFormPath(caseId, 'dates', yearGoalPath)
    case 'no_acceptance':
    case 'no_quote':
      return `/cases/${caseId}`
    default:
      return caseMarginPath(caseId, completed)
  }
}

export function yearCaseNote({ completed, on, atMost, costsIncomplete }: YearCase, today: string): string {
  const day = completed ? `${monthDay(on)} 驗收` : on <= today ? '等驗收，先算今年' : `預計 ${on.slice(0, 4) === today.slice(0, 4) ? monthDay(on) : fullDate(on)} 做完`
  return costsIncomplete ? `${day}・${unfinishedCostsText}` : atMost ? `${day}・成本還看不準` : day
}

export function usualCaseTitle({ profit }: YearGoal['usual']): string {
  return profit < 0 ? `平常一案虧 ${wanText(-profit)}` : `平常一案賺 ${wanText(profit)}`
}

export function usualCaseNote({ acceptedOn, completed, designFees, costsIncomplete }: UsualCaseSource, today: string): string {
  const day = acceptedOn === '' ? (completed ? '已封存' : '手上的，還沒驗收') : `${acceptedOn.slice(0, 4) === today.slice(0, 4) ? monthDay(acceptedOn) : fullDate(acceptedOn)} 驗收`
  return [day, designFees > 0 ? `含設計費 ${wanText(designFees)}` : '', costsIncomplete ? unfinishedCostsText : ''].filter(Boolean).join('・')
}

export function isMiddle(index: number, count: number): boolean {
  return index === Math.floor((count - 1) / 2) || index === Math.floor(count / 2)
}

export function nextCaseProfit({ total, costPercent }: Pick<NextCase, 'total' | 'costPercent'>, issuesInvoices: boolean): number {
  const revenue = issuesInvoices ? Math.round((total * 100) / (100 + taxPercent)) : total
  return revenue - Math.round((total * costPercent) / 100)
}

export function yearEffectText(year: YearGoal, next: NextCase): string {
  const profit = nextCaseProfit(next, year.issuesInvoices)
  const result = profit < 0 ? `虧 ${wanText(-profit)}` : `賺 ${wanText(profit)}`
  const how = isAtMost(year) ? '最多' : '大概'
  const finish = finishDay(next)
  if (finish.slice(0, 4) > year.year) {
    return `這案 ${fullDate(finish)} 才做完，大概${result}，算明年的；今年還是${how}留下 ${wanText(year.byYearEnd)}。`
  }
  const after = year.byYearEnd + profit
  const missing = missingTo(year.goal, after, year.usual).amount
  const goal = year.goal === 0 ? '' : missing > 0 ? `，離目標還差 ${wanText(missing)}` : missing === 0 ? '，剛好到目標' : `，超過目標 ${wanText(-missing)}`
  return `這案大概${result}，今年${how}從 ${wanText(year.byYearEnd)}變成 ${wanText(after)}${goal}。`
}
