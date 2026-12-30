import type { CrewAssignment, CrewExtraAsk, CrewExtraInPay, CrewIssue } from '../api/types.ts'
import { unbrokenMoney } from './format.ts'

export type ExtraChoices = Record<number, boolean>

type AskingIssue = Pick<CrewIssue, 'asksExtra' | 'extraDeclined' | 'changeOrderId' | 'status' | 'extraTotal' | 'crewName' | 'reporter'>

export function extraPending({ asksExtra, extraDeclined, changeOrderId, status }: Omit<AskingIssue, 'extraTotal' | 'crewName' | 'reporter'>): boolean {
  return Boolean(asksExtra) && !extraDeclined && changeOrderId === null && (status === 'open' || status === 'handled')
}

export function extraAskText({ crewName, reporter, extraTotal }: AskingIssue): string {
  return `${crewName || reporter || '師傅'}要加${extraTotal ? ` ${unbrokenMoney(extraTotal)}` : '錢'}`
}

export function chosenExtra({ issueId, included }: CrewExtraAsk, choices: ExtraChoices): boolean | undefined {
  return choices[issueId] ?? (included || undefined)
}

export function extrasUndecided(asks: CrewExtraAsk[], choices: ExtraChoices): boolean {
  return asks.some((ask) => chosenExtra(ask, choices) === undefined)
}

function addsNow(ask: CrewExtraAsk, choices: ExtraChoices): boolean {
  return ask.state === 'approved' && ask.amount > 0 && chosenExtra(ask, choices) === false
}

export function payWithExtras(pay: number, asks: CrewExtraAsk[], choices: ExtraChoices): number {
  return asks.filter((ask) => addsNow(ask, choices)).reduce((sum, { amount }) => sum + amount, pay)
}

export function extrasToSave(asks: CrewExtraAsk[], choices: ExtraChoices): CrewExtraInPay[] {
  return asks.map((ask) => ({ issueId: ask.issueId, included: chosenExtra(ask, choices) === true || addsNow(ask, choices) }))
}

export function extraLines({ agreedPay, extraAsks = [] }: Pick<CrewAssignment, 'agreedPay' | 'extraAsks'>): { id: number; text: string; missing: boolean }[] {
  if (!agreedPay) {
    return []
  }
  return extraAsks.map(({ issueId, amount, state, included }) => {
    const extra = `追加${amount ? ` ${unbrokenMoney(amount)}` : '的錢'}`
    if (included) {
      return { id: issueId, text: `已含${extra}`, missing: false }
    }
    return { id: issueId, text: state === 'approved' ? `還沒含業主同意的${extra}` : `還沒含${extra}`, missing: state === 'approved' }
  })
}
