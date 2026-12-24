import type { CrewClaimPay, CrewPayStage, ShareCrew } from '../api/types.ts'
import { crewClaimable } from './crewClaims.ts'
import { laborTotals } from './crewLabor.ts'
import { formatMoney } from './format.ts'
import { countedPay } from './payBalance.ts'
import { stageLabel } from './payStages.ts'

export type PayRow = { label: string; amount: number; recorded: number; paid: number; owed: number }

export type PayTable = { rows: PayRow[]; total: PayRow | null }

type Pay = { label: string; agreed: number; stages?: CrewPayStage[]; recorded: number; paid: number }

export function payTable({ label, agreed, stages = [], recorded, paid }: Pay): PayTable {
  const split = stages.length > 0 && sum(stages) === agreed ? stages.map((stage) => ({ label: stageLabel(stage), amount: stage.amount })) : [{ label, amount: agreed }]
  const beyond = Math.max(0, recorded - agreed)
  const parts = beyond > 0 ? [...split, { label: '議定以外', amount: beyond }] : split
  let [recordedLeft, paidLeft] = [recorded, paid]
  const rows = parts.map((part) => {
    const row = { ...part, recorded: Math.min(part.amount, recordedLeft), paid: Math.min(part.amount, paidLeft) }
    recordedLeft -= row.recorded
    paidLeft -= row.paid
    return { ...row, owed: row.amount - row.paid }
  })
  return { rows, total: rows.length > 1 ? { label: '合計', amount: agreed + beyond, recorded, paid, owed: agreed + beyond - paid } : null }
}

function sum(amounts: { amount: number }[]): number {
  return amounts.reduce((total, { amount }) => total + amount, 0)
}

function laborLabel(workerDays: number): string {
  return `點工 ${workerDays} 工`
}

export function crewPayTable({ pay, labor }: Pick<ShareCrew, 'pay' | 'labor'>): PayTable | null {
  if (labor) {
    const { workerDays, payable } = laborTotals(labor.dayRate, labor.days)
    return payTable({ label: laborLabel(workerDays), agreed: payable, recorded: labor.recorded ?? 0, paid: labor.paid ?? 0 })
  }
  return pay ? payTable({ label: '議定工錢', agreed: pay.agreed, stages: pay.stages, recorded: pay.recorded ?? 0, paid: pay.paid ?? 0 }) : null
}

export function claimPayTable({ agreed, dayRate, workerDays, stages, recorded, paid }: CrewClaimPay): PayTable | null {
  return agreed === null ? null : payTable({ label: dayRate ? laborLabel(workerDays) : '議定工錢', agreed, stages, recorded, paid })
}

export function crewPayRest(crew: Pick<ShareCrew, 'pay' | 'labor'>): string {
  const pay = crew.labor ?? crew.pay
  if (!pay) {
    return ''
  }
  const direct = pay.direct ?? 0
  const waiting = countedPay(pay) - (pay.recorded ?? 0)
  const claimable = crewClaimable(crew)
  return [
    direct > 0 ? `已記帳包含設計師另外記的 ${formatMoney(direct)}` : '',
    waiting > 0 ? `等設計師核對 ${formatMoney(waiting)}` : '',
    claimable > 0 ? `還可請 ${formatMoney(claimable)}` : '',
  ].filter(Boolean).join('・')
}

export function crewUnpaid(crew: Pick<ShareCrew, 'pay' | 'labor'>): number {
  const { recorded = 0, paid = 0 } = crew.labor ?? crew.pay ?? {}
  return recorded - paid
}
