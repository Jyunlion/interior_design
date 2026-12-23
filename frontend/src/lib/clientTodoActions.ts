import type { ClientTodoKind } from '../api/types.ts'

export const clientTodoActions: Record<ClientTodoKind, string> = {
  quote: '確認報價',
  change_order: '簽核變更單',
  payment: '工程款請款',
  design_fee: '設計費請款',
  advance: '代墊款請款',
  selections: '確認選材',
  meeting: '確認會議紀錄',
  acceptance: '完工驗收簽名',
  settlement: '確認結算單',
  drawing: '簽名確認圖面',
  task: '設計師請您',
  client_item: '自備品送到工地',
  feedback: '留下完工回饋',
  handover: '交屋點交簽收',
  proposal: '看設計提案、選方案',
  design_agreement: '簽設計委託單',
  needs: '確認需求清單',
  outlets: '確認開關插座表',
  cabinets: '確認櫃體表',
  item_sizes: '填家電家具尺寸',
}
