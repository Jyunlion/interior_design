import type { CaseClientTodo, ClientTodoKind } from '../api/types.ts'
import { formatShortDateTime, todayInTaipei, quantityText } from './format.ts'
import { unsentTodoText } from './unsentShares.ts'
import { formatDay } from './dateText.ts'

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
  construction_contract: '簽工程合約書',
  needs: '確認需求清單',
  outlets: '確認開關插座表',
  cabinets: '確認櫃體表',
  lights: '確認燈具表',
  doors: '確認室內門表',
  aircons: '確認冷氣配置表',
  item_sizes: '填家電家具尺寸',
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
    case 'item_sizes':
      return `還有 ${todo.count ?? 0} 項沒填好`
    default:
      return todo.label ?? todo.title
  }
}

export function waitingText(todo: CaseClientTodo): string {
  if (todo.unsent) {
    return unsentTodoText(todo)
  }
  const parts: string[] = []
  if (todo.since) {
    parts.push(todo.waitingDays > 0 ? `已等 ${todo.waitingDays} 天` : billedKinds.includes(todo.kind) ? '今天請款' : '今天送出')
  }
  if ((todo.signFrom ?? '') > todayInTaipei()) {
    parts.push(`${formatDay(todo.signFrom ?? '')} 起可以簽名`)
  }
  if (todo.kind === 'task') {
    parts.push('業主在進度連結按「我完成了」後會通知您')
  } else if (todo.kind === 'client_item') {
    parts.push('業主可在進度連結回報已買或已送到')
  } else if (todo.kind === 'item_sizes') {
    parts.push('業主在進度連結一項一項填')
  } else {
    parts.push(todo.openedAt ? `業主 ${formatShortDateTime(todo.openedAt)} 看過` : '業主還沒開連結')
  }
  return [...parts, unsentTodoText(todo)].filter(Boolean).join('・')
}
