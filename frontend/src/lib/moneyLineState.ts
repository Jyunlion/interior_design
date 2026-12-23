import type { ShareInstallments, ShareMoney, ShareMoneyExpected, ShareMoneyLine } from '../api/types.ts'
import { formatMoney } from './format.ts'
import { remainingAfterReports, transferPendingText, transferReportedLabel } from './payments.ts'

export function monthDay(isoDate: string): string {
  const [, month, day] = isoDate.split('-').map(Number)
  return `${month}/${day}`
}

export function fullDate(isoDate: string): string {
  const [year, month, day] = isoDate.split('-').map(Number)
  return `${year}/${month}/${day}`
}

function monthPart(day: number): string {
  if (day <= 10) {
    return '上旬'
  }
  return day <= 20 ? '中旬' : '下旬'
}

export function roughTime(isoDate: string, today: string): string {
  const [year, month, day] = isoDate.split('-').map(Number)
  const [thisYear, thisMonth] = today.split('-').map(Number)
  const needsYear = year !== thisYear && (year !== thisYear + 1 || month >= thisMonth)
  return `大約${needsYear ? ` ${year} 年` : ''} ${month} 月${monthPart(day)}`.replaceAll(' ', '\u00a0')
}

function billedAfter({ after, trade = '' }: ShareMoneyExpected): string {
  switch (after) {
    case 'trade_start':
      return `${trade}進場後請款`
    case 'trade_done':
      return `${trade}完工後請款`
    case 'accepted':
      return '驗收後請款'
    case 'quote_confirmed':
      return '簽約後請款'
    default:
      return ''
  }
}

export function expectedLabel(expected: ShareMoneyExpected | undefined, today: string): string {
  if (!expected) {
    return ''
  }
  if (expected.soon) {
    return '近期請款'
  }
  const condition = billedAfter(expected)
  if (!expected.on) {
    return condition
  }
  const time = roughTime(expected.on, today)
  return condition ? `${condition}，${time}` : `${time}請款`
}

export const estimateNote = '「大約」的時間依目前進度估計，實際以設計師請款為準。'

export function hasEstimate(lines: ShareMoneyLine[]): boolean {
  return lines.some((line) => Boolean(line.expected?.on))
}

function nextInSection(lines: ShareMoneyLine[]): ShareMoneyLine | undefined {
  const waiting = lines.filter((line) => line.status === 'pending' && line.amount > 0)
  return waiting.find((line) => line.expected?.soon || line.retentionDue) ?? waiting.find((line) => !line.retention) ?? waiting[0]
}

function nextRank(line: ShareMoneyLine): string {
  if (line.expected?.soon || line.retentionDue) {
    return ''
  }
  return line.expected?.on || '9999-12-31'
}

export function nextToBill(money: Pick<ShareMoney, 'construction' | 'designFees'>): ShareMoneyLine | undefined {
  const candidates = [nextInSection(money.designFees.lines), nextInSection(money.construction.lines)].filter((line) => line !== undefined)
  return candidates.sort((a, b) => nextRank(a).localeCompare(nextRank(b)))[0]
}

export type LineState = { badge: string; label: string; detail: string }

function retentionDetail(line: ShareMoneyLine, today: string): string {
  if (line.retentionDue) {
    return '保固期滿，待設計師請款'
  }
  if (line.retentionDueOn) {
    return `保固期滿後請款${line.expected?.on ? `，${roughTime(line.expected.on, today)}` : ''}`
  }
  return '完工驗收後起算保固期'
}

export function deadlineText(line: Pick<ShareMoneyLine, 'dueOn' | 'dueChangedFrom' | 'status'>): string {
  const passed = line.status === 'overdue' ? '，日期已過' : ''
  return `付款期限 ${monthDay(line.dueOn ?? '')}${line.dueChangedFrom ? `（原訂 ${monthDay(line.dueChangedFrom)}）` : ''}${passed}`
}

function partialDetail(line: ShareMoneyLine): string {
  const paid = line.paidAmount ?? 0
  return `已付 ${formatMoney(paid)}・尚待付款 ${formatMoney(Math.max(line.amount - paid, 0))}・${deadlineText(line)}`
}

export function outstanding(line: ShareMoneyLine): number {
  return Math.max(line.amount - (line.paidAmount ?? 0), 0)
}

export function stillDue(line: ShareMoneyLine): number {
  return remainingAfterReports(outstanding(line), line.reportedAmount, line.transferReported)
}

export function transferReportedDetail(line: ShareMoneyLine): string {
  const pending = transferPendingText(line.reportedAmount)
  const remaining = stillDue(line)
  return remaining > 0 ? `${pending}・尚差 ${formatMoney(remaining)}・${deadlineText(line)}` : pending
}

export function fullyReported(line: ShareMoneyLine): boolean {
  return Boolean(line.transferReported) && line.status !== 'paid' && stillDue(line) <= 0
}

function reportedAmountDetail(line: ShareMoneyLine): string {
  return line.reportedAmount ? `回報金額 ${formatMoney(line.reportedAmount)}` : ''
}

export function lineState(line: ShareMoneyLine, today: string): LineState {
  if (fullyReported(line)) {
    return { badge: 'received', label: transferReportedLabel, detail: reportedAmountDetail(line) }
  }
  const state = baseLineState(line, today)
  return line.transferReported && line.status !== 'paid' ? { ...state, detail: transferReportedDetail(line) } : state
}

function baseLineState(line: ShareMoneyLine, today: string): LineState {
  switch (line.status) {
    case 'paid': {
      const parts = []
      if (line.paidAmount !== undefined && line.paidAmount !== line.amount) {
        parts.push(`實收 ${formatMoney(line.paidAmount)}`)
      }
      if (line.waivedAmount) {
        parts.push(`設計師折讓 ${formatMoney(line.waivedAmount)}`)
      }
      if (line.receiptNo) {
        parts.push(`收據 ${line.receiptNo}`)
      }
      return { badge: 'paid', label: `已付 ${monthDay(line.paidOn ?? '')}`, detail: parts.join('・') }
    }
    case 'partial':
      return { badge: 'partial', label: '已付部分', detail: partialDetail(line) }
    case 'overdue':
      return { badge: line.paidAmount ? 'partial' : 'requested', label: line.paidAmount ? '已付部分' : '待付款', detail: line.paidAmount ? partialDetail(line) : deadlineText(line) }
    case 'requested':
      return { badge: 'requested', label: '待付款', detail: deadlineText(line) }
    default:
      return line.retention ? { badge: 'pending', label: '保留款', detail: retentionDetail(line, today) } : { badge: 'pending', label: '未請款', detail: expectedLabel(line.expected, today) || '待設計師請款' }
  }
}

export type AgreedLine = { amount: number; changes: number[] }

export function agreedLine(line: Pick<ShareMoneyLine, 'amount' | 'changeOrders'>): AgreedLine {
  return { amount: line.amount, changes: (line.changeOrders ?? []).map((change) => change.amount) }
}

function agreedAmount(line: AgreedLine): number {
  return line.amount - line.changes.reduce((sum, change) => sum + change, 0)
}

export function agreedShares(lines: AgreedLine[]): string[] {
  const total = lines.reduce((sum, line) => sum + agreedAmount(line), 0)
  return lines.map((line) => {
    const agreed = agreedAmount(line)
    return total > 0 && agreed > 0 ? `${Math.round((agreed * 100) / total)}%` : ''
  })
}

function changeParts(changes: number[]): string {
  const added = changes.filter((change) => change > 0).reduce((sum, change) => sum + change, 0)
  const reduced = changes.filter((change) => change < 0).reduce((sum, change) => sum - change, 0)
  return [added > 0 ? `追加 ${formatMoney(added)}` : '', reduced > 0 ? `減少 ${formatMoney(reduced)}` : ''].filter(Boolean).join('－')
}

export function agreedBreakdown(line: AgreedLine, share: string): string {
  const changes = changeParts(line.changes)
  if (!changes) {
    return share
  }
  if (!share) {
    return `變更單${changes}`
  }
  const added = line.changes.some((change) => change > 0)
  return `${share}：${formatMoney(agreedAmount(line))}${added ? '＋' : '－'}${changes}`
}

export function agreedBreakdowns(lines: AgreedLine[]): string[] {
  const shares = agreedShares(lines)
  return lines.map((line, index) => agreedBreakdown(line, shares[index]))
}

export function signedChangesText({ planned, lines, signedChanges = 0 }: ShareInstallments, quoteTotal: number): string {
  const sum = lines.reduce((total, line) => total + line.amount, 0)
  if (planned || signedChanges === 0 || sum - quoteTotal !== signedChanges) {
    return ''
  }
  const change = signedChanges > 0 ? `＋已簽的變更單 ${formatMoney(signedChanges)}` : `－已簽的變更單減少 ${formatMoney(-signedChanges)}`
  return `各期合計 ${formatMoney(sum)}＝這份報價 ${formatMoney(quoteTotal)}${change}`
}

export function installmentSummary(plan: ShareInstallments): string {
  if (plan.planned) {
    return `共 ${plan.lines.length} 期，合計 ${formatMoney(plan.lines.reduce((sum, line) => sum + line.amount, 0))}`
  }
  if (plan.current === undefined) {
    return `已付 ${formatMoney(plan.paid)}、尚未付 ${formatMoney(plan.after)}`
  }
  const thisTime = plan.thisTime > 0 ? `、這次 ${formatMoney(plan.thisTime)}` : ''
  return `已付 ${formatMoney(plan.paid)}${thisTime}、還沒請款 ${formatMoney(plan.after)}`
}
