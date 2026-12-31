import type { Case, DismissedTransferReport, TransferBatchReceipt, MilestonePayment, PaymentInput, PaymentMethod, PaymentMilestone, Receivable, Studio, TransferReport } from '../api/types.ts'
import { monthDay, taipeiDay, formatDay } from './dateText.ts'
import { formatDate, formatMoney, formatNearDate, formatShortDateTime, moneyExample, parseMoney, todayInTaipei } from './format.ts'
import { shareDueText } from './paymentDue.ts'
import { shareUrl } from './share.ts'
import { daysBetween } from './todos.ts'
import { toCaseClient } from './myWords.ts'
import { combinedPaymentTotal, installmentLabel } from './installments.ts'
import { dueOnBill, paymentShortfall, latestPayment, paymentMethods } from './paymentText.ts'

export function deadlineLabel(dueOn: string): string {
  return `期限 ${formatNearDate(dueOn)}`
}

export type Balance = Pick<PaymentMilestone, 'amount' | 'paidAmount' | 'status'>

export function paymentBalanceText(milestone: Balance & Pick<PaymentMilestone, 'waivedAmount'>): string {
  if (milestone.status !== 'paid') {
    return milestone.paidAmount > 0 ? `已收 ${formatMoney(milestone.paidAmount)}，尚差 ${formatMoney(paymentShortfall(milestone))}` : ''
  }
  if (milestone.waivedAmount) {
    return `差額 ${formatMoney(milestone.waivedAmount)} 已折讓不再收`
  }
  return milestone.paidAmount > milestone.amount ? `溢收 ${formatMoney(milestone.paidAmount - milestone.amount)}` : ''
}

export function partlyPaid(milestone: Balance): boolean {
  return milestone.paidAmount > 0 && paymentShortfall(milestone) > 0
}

export function overpaymentOffsetHint(milestone: Balance, later: Pick<PaymentMilestone, 'name' | 'label' | 'status'>[]): string {
  const next = later.find((m) => m.status !== 'paid')
  if (milestone.status !== 'paid' || milestone.paidAmount <= milestone.amount || !next) {
    return ''
  }
  return `多收的 ${formatMoney(milestone.paidAmount - milestone.amount)} 可抵下一期「${installmentLabel(next)}」；請款金額不會自動扣，請先跟業主說好。`
}

type AskedPayment = Pick<PaymentMilestone, 'name' | 'label' | 'amount' | 'paidAmount' | 'dueOn' | 'dueChangedFrom' | 'status' | 'requestedAt'>

export function newestPayment(milestone: Pick<PaymentMilestone, 'payments'>): MilestonePayment | undefined {
  return (milestone.payments ?? []).reduce<MilestonePayment | undefined>((newest, payment) => (newest && newest.id > payment.id ? newest : payment), undefined)
}

export function dueTogetherText(asked: number, dueTogether: number): string {
  if (dueTogether > asked) {
    return `連同其他還沒付的，這次共要付 ${formatMoney(dueTogether)}`
  }
  return dueTogether > 0 && dueTogether < asked ? `扣掉您已回報的匯款，這次要付 ${formatMoney(dueTogether)}` : ''
}

function detailsText(milestone: AskedPayment, dueTogether: number): string {
  return [dueTogetherText(paymentShortfall(milestone), dueTogether), '明細請看連結：'].filter(Boolean).join('，')
}

export function totalBilledDue(milestones: PaymentMilestone[]): number {
  return milestones.filter(({ requestedAt }) => requestedAt !== null).reduce((sum, milestone) => sum + dueOnBill(milestone), 0)
}

export function paymentMessage(caseData: Pick<Case, 'name' | 'clientName'>, milestone: AskedPayment, dueTogether = 0): string {
  const details = detailsText(milestone, dueTogether)
  if (milestone.paidAmount > 0) {
    const due = milestone.dueOn ? `，${shareDueText(milestone.dueOn, milestone.dueChangedFrom)}` : ''
    const late = milestone.status === 'overdue' ? `（付款期限${milestone.dueOn ? ` ${formatDay(milestone.dueOn)}` : '已過'}），方便的話再麻煩安排` : due
    return toCaseClient(caseData, `「${caseData.name}」${installmentLabel(milestone)} ${formatMoney(milestone.amount)} 已收到 ${formatMoney(milestone.paidAmount)}，謝謝您！尚待付款 ${formatMoney(paymentShortfall(milestone))}${late}，${details}`, milestone.status === 'overdue' ? 'paymentReminder' : 'payment')
  }
  const subject = `「${caseData.name}」${installmentLabel(milestone)} ${formatMoney(milestone.amount)}`
  if (milestone.status === 'overdue' && milestone.requestedAt) {
    const due = milestone.dueOn ? `（付款期限 ${formatDay(milestone.dueOn)}）` : ''
    return toCaseClient(caseData, `${subject} 已於 ${formatDate(milestone.requestedAt)} 請款${due}，目前還沒收到款項，想跟您確認一下，方便的話再麻煩安排，${details}`, 'paymentReminder')
  }
  const due = milestone.dueOn ? `，${shareDueText(milestone.dueOn, milestone.dueChangedFrom)}` : ''
  return toCaseClient(caseData, `${subject} 請款通知${due}，${details}`, 'payment')
}

export function receiptMessage(caseData: Pick<Case, 'name' | 'clientName'>, milestone: PaymentMilestone, dueTogether = 0): string {
  const latest = latestPayment(milestone)
  const amount = latest?.amount ?? milestone.paidAmount
  const paidOn = latest?.paidOn ?? milestone.paidAt
  const receiptNo = latest?.receiptNo || milestone.receiptNo
  const received = `「${caseData.name}」${installmentLabel(milestone)} ${formatMoney(amount)} 已於 ${formatDate(paidOn)} 收到`
  const number = receiptNo ? `（發票／收據號碼 ${receiptNo}）` : ''
  const shortfall = paymentShortfall(milestone)
  const rest = shortfall > 0 ? `${[`本期尚待付款 ${formatMoney(shortfall)}`, dueTogetherText(shortfall, dueTogether)].filter(Boolean).join('，')}，` : ''
  return toCaseClient(caseData, `${received}，謝謝您！${rest}收款收據${number}請看連結：`)
}

export function batchReceiptMessage(caseData: Pick<Case, 'name' | 'clientName'>, receipts: TransferBatchReceipt[]): string {
  const total = receipts.reduce((sum, receipt) => sum + receipt.amount, 0)
  const days = new Set(receipts.map((receipt) => receipt.paidOn))
  const when = days.size === 1 ? `已於 ${formatDate(receipts[0].paidOn)} 收到` : '都已收到'
  const lines = receipts.map((receipt) => `・${receipt.milestoneName} ${formatMoney(receipt.amount)}，收據：\n${shareUrl(receipt.shareToken)}`)
  return toCaseClient(caseData, [`「${caseData.name}」以下 ${receipts.length} 期共 ${formatMoney(total)} ${when}：`, ...lines, '謝謝您！'].join('\n'))
}

type CombinedLine = Pick<PaymentMilestone, 'name' | 'label' | 'amount' | 'dueOn' | 'shareToken'>

function combinedPaymentLines(milestones: CombinedLine[]): string[] {
  return milestones.map((milestone) => {
    const due = milestone.dueOn ? `，請於 ${formatDay(milestone.dueOn)}前付款` : ''
    return `・${installmentLabel(milestone)} ${formatMoney(milestone.amount)}${due}，明細：\n${shareUrl(milestone.shareToken)}`
  })
}

export function combinedPaymentMessage(caseData: Pick<Case, 'name' | 'clientName'>, milestones: CombinedLine[], owedBefore = 0): string {
  const total = combinedPaymentTotal(milestones)
  const together = dueTogetherText(total, total + owedBefore)
  const head = `「${caseData.name}」以下 ${milestones.length} 期一起請款，共 ${formatMoney(total)}：`
  const howToPay = '可以一次匯總額，在其中一期的連結按「我已匯款」回報一次就好；分開付就每期各自回報，謝謝您！'
  return toCaseClient(caseData, [head, ...combinedPaymentLines(milestones), ...(together ? [`${together}。`] : []), howToPay].join('\n'), 'payment')
}

type UnpaidRequested = Pick<PaymentMilestone, 'status' | 'shareToken'>

export function unpaidRequested<T extends UnpaidRequested>(milestones: T[]): T[] {
  return milestones.filter((m) => (m.status === 'requested' || m.status === 'partial' || m.status === 'overdue') && m.shareToken !== '')
}

const FRESH_REQUEST_DAYS = 3

type ReminderLine = CombinedLine & Pick<PaymentMilestone, 'paidAmount' | 'status' | 'requestedAt' | 'transferReports'>

function reminderOverdue(milestone: Pick<PaymentMilestone, 'status' | 'dueOn' | 'requestedAt'>, today: string): boolean {
  if (milestone.status === 'overdue') {
    return true
  }
  if (milestone.dueOn) {
    return milestone.dueOn < today
  }
  return milestone.requestedAt !== null && daysBetween(taipeiDay(milestone.requestedAt), today) > FRESH_REQUEST_DAYS
}

function sortedByDeadline<T extends Pick<PaymentMilestone, 'dueOn'>>(milestones: T[]): T[] {
  return [...milestones].sort((a, b) => (a.dueOn ?? '9999-12-31').localeCompare(b.dueOn ?? '9999-12-31'))
}

export function combinedReminderMessage(caseData: Pick<Case, 'name' | 'clientName'>, milestones: ReminderLine[], dueTogether = 0, today: string = todayInTaipei()): string {
  const owed = sortedByDeadline(milestones).map((m) => ({ ...m, amount: dueOnBill(m), late: reminderOverdue(m, today) }))
  const lateCount = owed.filter((m) => m.late).length
  const asked = combinedPaymentTotal(owed)
  const total = formatMoney(asked)
  const together = dueTogetherText(asked, dueTogether)
  const head =
    lateCount === 0
      ? `「${caseData.name}」提醒您以下 ${owed.length} 期款項，共 ${total}，期限如下：`
      : lateCount === owed.length
        ? `「${caseData.name}」以下 ${owed.length} 期款項還沒收到，共 ${total}，想跟您確認一下：`
        : `「${caseData.name}」提醒您以下 ${owed.length} 期款項，共 ${total}：`
  const lines = owed.map((m) => {
    const due = m.dueOn ? (m.dueOn < today ? `（付款期限 ${formatDay(m.dueOn)}）` : `，請於 ${formatDay(m.dueOn)}前付款`) : ''
    const late = lateCount > 0 && lateCount < owed.length && m.late ? '，還沒收到，想跟您確認' : ''
    return `・${installmentLabel(m)} ${formatMoney(m.amount)}${due}${late}${m.shareToken && `，明細：\n${shareUrl(m.shareToken)}`}`
  })
  const tail = `${lateCount === 0 ? '' : '方便的話再麻煩安排，'}可以一次匯總額，在其中一期的連結按「我已匯款」回報一次就好，謝謝您！`
  return toCaseClient(caseData, [head, ...lines, ...(together ? [`${together}。`] : []), tail].join('\n'), 'paymentReminder')
}

export type CaseBillingGroup<T> = { caseId: number; items: T[] }

export function billingByCase<T extends { caseId: number }>(items: T[]): CaseBillingGroup<T>[] {
  const groups: CaseBillingGroup<T>[] = []
  for (const item of items) {
    const group = groups.find((g) => g.caseId === item.caseId)
    if (group) {
      group.items.push(item)
    } else {
      groups.push({ caseId: item.caseId, items: [item] })
    }
  }
  return groups
}

export function transferReportSummary(report: TransferReport): string {
  const last5 = report.accountLast5 ? `（末五碼 ${report.accountLast5}）` : ''
  return `${report.reportedBy} ${monthDay(taipeiDay(report.reportedAt))} 回報已匯款 ${formatMoney(report.amount)}${last5}`
}

export function checkBankText({ amount, accountLast5 }: Pick<TransferReport, 'amount' | 'accountLast5'>): string {
  return `先看存摺或網銀，${accountLast5 ? `末五碼 ${accountLast5} 的 ` : ''}${formatMoney(amount)} 真的入帳了再確認。`
}

export function paymentMethodLabel(method: PaymentMethod | undefined): string {
  return paymentMethods.find((option) => option.value === method)?.label ?? '未記錄'
}

export type TypedPayment = { amount: string; paidOn: string; receiptNo: string; method: PaymentMethod; accountLast5: string }

export function readPayment({ amount, paidOn, receiptNo, method, accountLast5 }: TypedPayment): { input: PaymentInput } | { error: string } {
  const paidAmount = parseMoney(amount)
  if (paidAmount === null || paidAmount <= 0) {
    return { error: `收款金額要大於 0，${moneyExample}` }
  }
  const last5 = method === 'transfer' ? accountLast5 : ''
  if (last5 !== '' && last5.length !== 5) {
    return { error: '帳號末五碼要填 5 個數字，或留空' }
  }
  return { input: { paidAmount, paidOn, receiptNo, method, accountLast5: last5 } }
}

export const dismissReasons = ['尚未收到這筆款項', '金額不符', '重複回報']

export const maxDismissReasonLength = 100

export function dismissedReportMessage(caseData: Pick<Case, 'name' | 'clientName'>, milestone: Pick<PaymentMilestone, 'name' | 'label'>, report: DismissedTransferReport): string {
  const reason = report.reason ? `：${report.reason}` : ''
  return toCaseClient(caseData, `「${caseData.name}」${installmentLabel(milestone)}您 ${monthDay(taipeiDay(report.reportedAt))} 回報的匯款 ${formatMoney(report.amount)}，我這邊還沒辦法確認${reason}。如果已經匯款，麻煩回傳轉帳明細或帳號末五碼給我，謝謝您！付款資訊請看連結：`, 'paymentReminder')
}

export const maxPaymentDeleteReasonLength = 100

export function paymentDeleteEffects(
  milestone: Pick<PaymentMilestone, 'amount' | 'paidAmount' | 'waivedAmount'>,
  payment: Pick<MilestonePayment, 'amount'>,
): string[] {
  const remaining = Math.max(milestone.paidAmount - payment.amount, 0)
  const status =
    remaining >= milestone.amount
      ? '這期仍然收清'
      : remaining > 0
        ? `這期變回「部分收款」，尚差 ${formatMoney(milestone.amount - remaining)}`
        : '這期變回「已請款」，超過付款期限會顯示逾期'
  return [
    `這期已收從 ${formatMoney(milestone.paidAmount)} 變成 ${formatMoney(remaining)}；${status}`,
    ...(milestone.waivedAmount && remaining < milestone.amount ? [`原本的折讓 ${formatMoney(milestone.waivedAmount)} 會一併取消`] : []),
    '業主的收據連結、應收帳款、月報、帳務 CSV 與現金流都會扣掉這筆',
    '如果這筆是從業主的匯款回報確認的，回報會回到待確認',
    '已送出但業主還沒確認的結算單，要重新產生再傳',
  ]
}

type Reminded = { lastRemindedAt?: string | null; remindCount?: number }

export function remindedText(reminded: Reminded): string {
  if (!reminded.lastRemindedAt) {
    return '還沒傳過催款訊息'
  }
  const count = (reminded.remindCount ?? 0) > 1 ? `，共 ${reminded.remindCount} 次` : ''
  return `上次提醒 ${formatShortDateTime(reminded.lastRemindedAt)}${count}`
}

function bankLine(studio: Pick<Studio, 'bankName' | 'bankAccount' | 'accountName'> | null): string {
  const account = (studio?.bankAccount ?? '').trim()
  if (!account) {
    return ''
  }
  const holderName = (studio?.accountName ?? '').trim()
  const holder = holderName ? `（戶名 ${holderName}）` : ''
  return `\n匯款帳號：${[(studio?.bankName ?? '').trim(), account].filter(Boolean).join(' ')}${holder}`
}

export function overdueNudgeMessage(receivable: Receivable, studio: Pick<Studio, 'bankName' | 'bankAccount' | 'accountName'> | null, dueTogether = 0): string {
  const subject = `「${receivable.caseName}」${receivable.name}`
  const paid = receivable.paidAmount ?? 0
  const due = receivable.dueOn ? `原訂付款期限 ${formatDay(receivable.dueOn)}` : '已過付款期限'
  const amount = formatMoney(receivable.amount)
  const others = dueTogetherText(receivable.amount, dueTogether)
  const together = others && `${others}。`
  const body =
    (receivable.remindCount ?? 0) === 0
      ? paid > 0
        ? `打擾了～${subject}已收到 ${formatMoney(paid)}，謝謝您！本期尚差 ${amount}，${due}，方便時再麻煩您安排。${together}如果已經匯款，請忽略這則訊息，謝謝您！`
        : `打擾了～${subject} ${amount}，${due}，目前這邊還沒看到款項，想跟您確認一下，方便時再麻煩您安排。${together}如果已經匯款，請忽略這則訊息，謝謝您！`
      : `再跟您確認一下${subject}${paid > 0 ? `（已收 ${formatMoney(paid)}）` : ''}尚待付款 ${amount}，${due}，目前已超過 ${receivable.daysOverdue ?? 0} 天。${together}想麻煩您這幾天協助安排，若付款上有任何問題，也歡迎直接跟我說，謝謝您！`
  const link = receivable.shareToken ? `\n付款明細請看連結：\n${shareUrl(receivable.shareToken)}` : ''
  return toCaseClient({ name: receivable.caseName, clientName: receivable.clientName ?? '' }, `${body}${bankLine(studio)}${link}`, 'paymentReminder')
}

export type TransferBatchPart = { milestoneName: string; report: TransferReport }

export type TransferBatch = { batchId: number; parts: TransferBatchPart[]; total: number; report: TransferReport }

export function transferBatches(milestones: Pick<PaymentMilestone, 'name' | 'label' | 'status' | 'transferReports'>[]): TransferBatch[] {
  const batches = new Map<number, TransferBatchPart[]>()
  for (const milestone of milestones) {
    if (milestone.status === 'paid') {
      continue
    }
    for (const report of milestone.transferReports ?? []) {
      if (report.batchId === undefined) {
        continue
      }
      const parts = batches.get(report.batchId) ?? []
      parts.push({ milestoneName: installmentLabel(milestone), report })
      batches.set(report.batchId, parts)
    }
  }
  return [...batches.entries()]
    .filter(([, parts]) => parts.length > 1)
    .map(([batchId, parts]) => ({ batchId, parts, total: parts.reduce((sum, part) => sum + part.report.amount, 0), report: parts[0].report }))
}

export function combinedRequestLabel(items: { amount: number }[]): string {
  return `一起請款（${items.length} 期）${formatMoney(combinedPaymentTotal(items))}`
}
