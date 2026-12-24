import type { CrewPayStage, WorkOrderPayment, WorkOrderStage } from '../api/types.ts'
import { unbrokenMoney } from './format.ts'
import { stageLabel } from './payStages.ts'

type Order = { payment: WorkOrderPayment; paymentNote: string; payStages?: WorkOrderStage[]; total: number }

function percentOf(total: number, percent: number): number {
  return Math.sign(total) * Math.floor((Math.abs(total) * percent + 50) / 100)
}

function stageAmounts(stages: WorkOrderStage[], total: number): CrewPayStage[] {
  let [percent, before] = [0, 0]
  return stages.map((stage) => {
    percent += stage.percent
    const upTo = percentOf(total, percent)
    const amount = upTo - before
    before = upTo
    return { ...stage, amount }
  })
}

export function stagePaymentText({ payment, paymentNote, payStages = [], total }: Order): string {
  if (payment !== 'installments' || payStages.length === 0) {
    return ''
  }
  return ['分次付', ...stageAmounts(payStages, total).map((stage) => `${stageLabel(stage)}：${unbrokenMoney(stage.amount)}`), paymentNote].filter(Boolean).join('\n')
}
