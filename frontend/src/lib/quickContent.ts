import type { ExpenseInput, PunchItemInput, QuickRecord, QuickRecordInput, TodoInput } from '../api/types.ts'
import type { ExpenseDraft } from './expenseDraft.ts'
import { formatMoney, parseMoney } from './format.ts'
import { describedPunch } from './punch.ts'
import type { SpotDraft } from './photoSpots.ts'
import { photoCount, type QuickDraft } from './quickDrafts.ts'
import type { QuickNote } from './quickLog.ts'
import { parseInputInvoiceNo } from './receiptNo.ts'
import { formatDay } from './schedule.ts'
import { siteLogAnchor } from './siteLogs.ts'
import { caseTodosAnchor } from './todos.ts'

function expenseOf({ input, amount, invoiceNo }: ExpenseDraft): ExpenseInput | null {
  const parsedAmount = parseMoney(amount)
  const parsedInvoice = parseInputInvoiceNo(invoiceNo)
  return parsedAmount !== null && parsedAmount > 0 && input.payee.trim() !== '' && parsedInvoice !== null ? { ...input, amount: parsedAmount, invoiceNo: parsedInvoice } : null
}

export function contentToSend(draft: QuickDraft): QuickRecordInput | null {
  const record: QuickRecordInput = { key: draft.key, siteLog: null, expense: null, todo: null, punchItem: null }
  if (draft.value === null) {
    return null
  }
  if (draft.kind === 'log') {
    const note = draft.value as QuickNote
    return { ...record, siteLog: { ...note, logDate: draft.day, summary: note.summary.trim(), stopReason: note.stopReason ?? '' } }
  }
  if (draft.kind === 'expense') {
    const expense = expenseOf(draft.value as ExpenseDraft)
    return expense && { ...record, expense }
  }
  if (draft.kind === 'todo') {
    return { ...record, todo: draft.value as TodoInput }
  }
  if (draft.kind === 'spot') {
    const { spotId, name, photoIds } = draft.value as SpotDraft
    return { ...record, spotPhoto: { spotId, name, photoId: photoIds[0], takenOn: draft.day } }
  }
  return { ...record, punchItem: describedPunch(draft.value as PunchItemInput) }
}

export function describeDraft(draft: QuickDraft, today: string, addedToLog = false): string {
  const day = draft.day === today ? '今天' : formatDay(draft.day)
  if (draft.kind === 'log') {
    const photos = photoCount(draft)
    return [addedToLog ? `加進${day}已有的日誌` : `${draft.day === today ? '' : day}日誌`, photos > 0 ? `${photos} 張照片` : ''].filter(Boolean).join('，')
  }
  if (draft.kind === 'expense') {
    const { input, amount } = draft.value as ExpenseDraft
    return `支出：${input.payee.trim()} ${formatMoney(parseMoney(amount) ?? 0)}`
  }
  if (draft.kind === 'todo') {
    return `待辦：${(draft.value as TodoInput).title.trim()}`
  }
  if (draft.kind === 'spot') {
    return `${(draft.value as SpotDraft).name}的同角度照片`
  }
  const { location, trade, description } = describedPunch(draft.value as PunchItemInput)
  return `缺失：${[location.trim(), trade.trim(), description].filter(Boolean).join('・')}`
}

export function recordPath(draft: QuickDraft, record: QuickRecord): string {
  const places = { log: `?tab=logs#${siteLogAnchor(record.id)}`, expense: '?tab=expenses', todo: `#${caseTodosAnchor}`, punch: '?tab=punch', spot: `/spots/${record.id}` }
  return `/cases/${draft.caseId}${places[draft.kind]}`
}
