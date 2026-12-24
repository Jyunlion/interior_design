import type { CrewPayMoment, CrewPayStage, ShareCrew } from '../api/types.ts'
import { crewClaimable } from './crewClaims.ts'
import { unbrokenMoney } from './format.ts'
import { countedPay } from './payBalance.ts'
import { dueBy, momentOrder, stageLabel } from './payStages.ts'
import { formatDay } from './schedule.ts'

type PaidCrew = Pick<ShareCrew, 'startsOn' | 'doneAt' | 'pay' | 'labor'>

export function reachedMoment({ startsOn, doneAt, pay }: Pick<PaidCrew, 'startsOn' | 'doneAt' | 'pay'>, today: string): CrewPayMoment | null {
  if (pay?.caseAccepted) {
    return 'acceptance'
  }
  if (doneAt) {
    return 'finish'
  }
  return startsOn <= today ? 'entry' : null
}

function claimableAt(crew: Pick<PaidCrew, 'pay' | 'labor'>, reached: CrewPayMoment | null): number {
  const stages = crew.pay?.stages ?? []
  return crew.pay && stages.length > 0 ? Math.max(0, dueBy(stages, reached) - countedPay(crew.pay)) : crewClaimable(crew)
}

export function claimableOnceDone(crew: Pick<PaidCrew, 'pay' | 'labor'>): number {
  return claimableAt(crew, crew.pay?.caseAccepted ? 'acceptance' : 'finish')
}

export function suggestedClaim(crew: PaidCrew, today: string): number {
  if (crew.pay?.splitUnknown) {
    return 0
  }
  const due = claimableAt(crew, reachedMoment(crew, today))
  const stages = crew.pay?.stages ?? []
  if (due > 0 || !crew.pay || stages.length === 0) {
    return due
  }
  const counted = countedPay(crew.pay)
  const next = stages.map(({ at }) => dueBy(stages, at)).find((covered) => covered > counted)
  return next === undefined ? 0 : next - counted
}

type StageShare = CrewPayStage & { claimed: number; part: 'whole' | 'rest' | 'some' }

function claimedStages(stages: CrewPayStage[], before: number, amount: number): StageShare[] {
  let start = 0
  return stages.flatMap((stage) => {
    const [from, to] = [start, start + stage.amount]
    start = to
    const claimed = Math.min(to, before + amount) - Math.max(from, before)
    if (amount <= 0 || claimed <= 0) {
      return []
    }
    const part = claimed === stage.amount ? 'whole' : before + amount >= to ? 'rest' : 'some'
    return [{ ...stage, claimed, part }]
  })
}

const partTexts = { whole: '', rest: ' 還差的', some: ' 的一部分' }

export function claimStagesLine(stages: CrewPayStage[] | undefined, before: number, amount: number | null): string {
  const covered = claimedStages(stages ?? [], before, amount ?? 0)
  return covered.length > 0 ? `這筆是${covered.map((stage) => `${stageLabel(stage)}${partTexts[stage.part]}（${unbrokenMoney(stage.claimed)}）`).join('＋')}` : ''
}

export function earlyClaimReason(crew: PaidCrew, amount: number, today: string): string {
  const reached = reachedMoment(crew, today)
  if (reached === null) {
    return `還沒進場，進場日是 ${formatDay(crew.startsOn)}。`
  }
  const stages = crew.pay?.stages ?? []
  const early = claimedStages(stages, crew.pay ? countedPay(crew.pay) : 0, amount).find(({ at }) => momentOrder(at) > momentOrder(reached))
  if (!early) {
    return ''
  }
  return early.at === 'finish' ? `裡面有${stageLabel(early)}那期，您還沒回報完工。` : `裡面有${stageLabel(early)}那期，業主還沒驗收。`
}
