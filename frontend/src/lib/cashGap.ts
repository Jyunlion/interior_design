import type { CaseCashGap, CashGapLeftOut, CashGapReason, CashGapSuggestion, CashLow, InstallmentTermsChange } from '../api/cashGap.ts'
import { tradeName } from './caseProfit.ts'
import { materialOrderCasePath, caseFormPath } from './casePlaces.ts'
import { monthDay } from './dateText.ts'
import { unbrokenMoney } from './format.ts'

export function lowestText({ lowest, today, leftOut }: Pick<CaseCashGap, 'today' | 'leftOut'> & { lowest: CashLow }): string {
  const day = lowest.on === today ? '現在' : `${monthDay(lowest.on)} `
  if (lowest.amount >= 0) {
    return `業主的錢都比要付的先到，${day}最低，還剩 ${unbrokenMoney(lowest.amount)}。`
  }
  const short = `${day}最多要先墊 ${unbrokenMoney(-lowest.amount)}`
  if (lowest.before) {
    return `${short}，在第 ${lowest.before.number} 期「${lowest.before.name}」進來之前。`
  }
  return leftOut.some(({ reason }) => reason === 'retention') ? `${short}，那時只剩保固金還沒收。` : `${short}，那時期款都收完了。`
}

export type GapLine = { text: string; to?: string; label?: string }

function namesText(names: string[]): string {
  return names.map(tradeName).join('、')
}

function amountText(amount: number | undefined): string {
  return amount ? ` ${unbrokenMoney(amount)}` : ''
}

export function missingLine({ reason, names, amount }: CashGapLeftOut, caseId: number, signed: boolean): GapLine {
  const schedule = { to: `/cases/${caseId}?tab=schedule`, label: '去排程' }
  const expenses = { to: `/cases/${caseId}?tab=expenses`, label: '去支出' }
  const caseDetails = { to: caseFormPath(caseId, 'dates'), label: '去案件資料' }
  const lines: Record<CashGapReason, GapLine> = {
    cost: { text: `${namesText(names)}還沒有成本，${signed ? '談好工錢就會算進來' : '在報價的項目填成本'}`, ...(signed ? schedule : {}) },
    materials: { text: `${namesText(names)}的材料費還沒記`, ...expenses },
    not_scheduled: { text: `${namesText(names)}還沒排進場`, ...schedule },
    no_arrival_day: { text: `${namesText(names)}訂的料還沒填到貨日`, to: materialOrderCasePath(caseId), label: '去叫料' },
    no_pay_day: { text: `${namesText(names)}${amountText(amount)}，不知道哪天付` },
    visits_over: { text: `${namesText(names)}進場日過了，成本還剩${amountText(amount)}沒記`, ...expenses },
    start_on: { text: '還沒填預計開工日', ...caseDetails },
    billing_day: { text: `${names.map((name) => `「${name}」`).join('')}推不出請款日，請填好開工與完工日`, ...caseDetails },
    installments: { text: '還沒設付款分期' },
    retention: { text: `${names.join('、')}${amountText(amount)}` },
  }
  return lines[reason]
}

export function leftOutText({ reason, names, amount }: CashGapLeftOut): string {
  if (reason === 'retention') {
    return `${names.join('、')}${amountText(amount)} 驗收後才收，沒算進圖裡。`
  }
  return `${namesText(names)}${amountText(amount)} 不知道哪天付，沒算進圖裡，實際可能要墊更多。`
}

function shareText({ before, after }: InstallmentTermsChange): string {
  if (after.percentMilli > 0) {
    return `${before.percentMilli / 1000}% → ${after.percentMilli / 1000}%`
  }
  return `${unbrokenMoney(before.amount)} → ${unbrokenMoney(after.amount)}`
}

function changeText(change: CashGapSuggestion['changes'][number]): string {
  const { number, before, after } = change
  const installment = `第 ${number} 期「${before.name}」`
  if (before.amount !== after.amount) {
    return `${installment}${shareText(change)}`
  }
  return `${installment}改成${after.trade ? `${tradeName(after.trade)}進場` : after.name}就請款`
}

export function suggestionText({ changes }: Pick<CashGapSuggestion, 'changes'>): string {
  return changes.map(changeText).join('，')
}

export function suggestionResult(current: CashLow, { lowest }: Pick<CashGapSuggestion, 'lowest'>): string {
  if (lowest.amount >= 0) {
    return '這樣就不用先墊'
  }
  return `最多先墊 ${unbrokenMoney(-lowest.amount)}，少墊 ${unbrokenMoney(lowest.amount - current.amount)}`
}

export function undone({ changes }: Pick<CashGapSuggestion, 'changes'>): InstallmentTermsChange[] {
  return changes.map(({ id, before, after }) => ({ id, before: after, after: before }))
}

export function clientKnowsText(quote: CaseCashGap['quote']): string {
  if (quote === 'confirmed') {
    return '業主已經確認過這份分期，先跟業主說好再改。'
  }
  return quote === 'sent' ? '報價已經傳給業主，套用後業主看到的分期會跟著變，記得說一聲。' : ''
}
