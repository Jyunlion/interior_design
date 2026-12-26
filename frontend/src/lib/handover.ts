import type { HandoverItem, HandoverItemInput } from '../api/types.ts'
import { formatDate } from './format.ts'
import type { MessageCase } from './myWords.ts'
import { toCaseClient } from './myWords.ts'

export const handoverAnchor = 'case-handover'
export const maxHandoverName = 50
export const maxHandoverNote = 200
export const maxHandoverQuantity = 999

export const commonHandoverItems = ['大門鑰匙', '信箱鑰匙', '遙控器', '保固書', '家電說明書', '剩餘材料'] as const

export const emptyHandoverItem: HandoverItemInput = { name: '', quantity: 1, note: '', photoId: null }

export function quickAddChoices(items: Pick<HandoverItem, 'name'>[]): string[] {
  const listed = new Set(items.map((item) => item.name.trim()))
  return commonHandoverItems.filter((name) => !listed.has(name))
}

export function receivedCount(items: Pick<HandoverItem, 'receivedAt'>[]): number {
  return items.filter((item) => item.receivedAt).length
}

export function handoverSignedLine(signedAt: string): string {
  return `已簽收交屋（${formatDate(signedAt)}）`
}

export function handoverItemLabel(item: Pick<HandoverItem, 'name' | 'quantity'>): string {
  return `${item.name} ×${item.quantity}`
}

export function handoverMessage(caseData: MessageCase, items: Pick<HandoverItem, 'name' | 'quantity'>[]): string {
  const list = items.map((item) => `・${handoverItemLabel(item)}`).join('\n')
  return toCaseClient(caseData, `「${caseData.name}」交屋要交給您的東西整理在這裡：\n${list}\n收到後麻煩在連結上逐項勾「已收到」，全部確認後簽名，留個交屋紀錄：`)
}

export function handoverReminderMessage(caseData: MessageCase, pending: number, link: string): string {
  const status = pending > 0 ? `還有 ${pending} 項等您確認收到` : '您都確認收到了，只差簽名'
  return toCaseClient(caseData, `「${caseData.name}」的交屋點交清單${status}，方便時麻煩點連結確認並簽名；如果有東西沒收到或數量不對，也請跟我說，謝謝！\n${link}`, 'waiting')
}
