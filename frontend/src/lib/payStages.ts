import type { CrewPayMoment, CrewPayStage, WorkOrderStage } from '../api/types.ts'

export const payMoments: { at: CrewPayMoment; label: string }[] = [
  { at: 'entry', label: '進場' },
  { at: 'finish', label: '完工' },
  { at: 'acceptance', label: '驗收後' },
]

export function momentOrder(at: CrewPayMoment): number {
  return payMoments.findIndex((moment) => moment.at === at)
}

function momentLabel(at: CrewPayMoment): string {
  return payMoments[momentOrder(at)].label
}

export function stageLabel({ at, percent }: WorkOrderStage): string {
  return percent > 0 ? `${momentLabel(at)} ${percent}%` : momentLabel(at)
}

export function stagesText(stages: WorkOrderStage[]): string {
  return stages.map(stageLabel).join('、')
}

export function dueBy(stages: CrewPayStage[], reached: CrewPayMoment | null): number {
  return reached === null ? 0 : stages.filter(({ at }) => momentOrder(at) <= momentOrder(reached)).reduce((sum, { amount }) => sum + amount, 0)
}

export function claimedStages(stages: CrewPayStage[], before: number, amount: number): CrewPayStage[] {
  let start = 0
  return stages.filter((stage) => {
    const [from, to] = [start, start + stage.amount]
    start = to
    return amount > 0 && from < before + amount && to > before
  })
}
