import type { CaseClientTodo, ClientTodoKind } from '../api/types.ts'
import { quantityText } from './clientItems.ts'

export const clientTodoActions: Record<ClientTodoKind, string> = {
  quote: '確認報價',
  change_order: '簽變更單',
  payment: '付工程款',
  design_fee: '付設計費',
  advance: '付代墊款',
  selections: '確認選材',
  meeting: '確認會議紀錄',
  acceptance: '完工驗收簽名',
  settlement: '確認結算單',
  drawing: '簽名確認圖面',
  task: '設計師交辦',
  client_item: '自備品送到工地',
  feedback: '留下完工回饋',
  handover: '交屋點交簽收',
  proposal: '看設計提案、選方案',
  design_agreement: '簽設計委託單',
}

export const billedKinds: ClientTodoKind[] = ['payment', 'design_fee', 'advance']

export function clientTodoDetail(todo: CaseClientTodo): string {
  switch (todo.kind) {
    case 'selections':
      return `${todo.count ?? 0} 項待選`
    case 'acceptance':
      return '缺失都已改善'
    case 'handover':
      return todo.count ? `業主還有 ${todo.count} 項沒勾收到` : '業主都勾了，等簽名'
    case 'client_item':
      return `${todo.title}${quantityText(todo.count ?? 1)}`
    default:
      return todo.title
  }
}
