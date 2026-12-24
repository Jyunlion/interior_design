import type { FinishChange, ProgressStage } from '../api/types.ts'
import { taipeiDay } from './dateText.ts'
import { addDays, formatDay } from './schedule.ts'
import { type ScheduleItem, scheduleBeyondFinish } from './scheduleChart.ts'
import { daysBetween } from './todos.ts'

const newsDays = 14

export type HomeProgress = {
  stage?: ProgressStage | null
  schedule: ScheduleItem[]
  finishChanges: FinishChange[]
  finishOn?: string
  acceptedAt?: string | null
  shiftedOn?: string
}

export function finishCountdown({ stage, schedule, finishOn, acceptedAt }: HomeProgress, today: string): string {
  const building = stage && ['working', 'not_started'].includes(stage.phase)
  if (!finishOn || !building || acceptedAt || finishOn < today || scheduleBeyondFinish(schedule, finishOn, today)) {
    return ''
  }
  const days = daysBetween(today, finishOn)
  return days === 0 ? '預計今天完工' : `離預計完工還有 ${days} 天`
}

function recentFinishChange(changes: FinishChange[], today: string): FinishChange | undefined {
  const last = changes.at(-1)
  return last?.fromOn && last.toOn && addDays(taipeiDay(last.changedAt), newsDays) >= today ? last : undefined
}

export function scheduleNews({ schedule, finishChanges, finishOn, acceptedAt, shiftedOn }: HomeProgress, today: string): string {
  if (acceptedAt) {
    return ''
  }
  const change = recentFinishChange(finishChanges, today)
  if (change && change.toOn === finishOn) {
    return `預計完工日${change.toOn > change.fromOn ? '改到' : '提前到'} ${formatDay(change.toOn)}，原本 ${formatDay(change.fromOn)}`
  }
  if (!shiftedOn) {
    return ''
  }
  if (!finishOn) {
    return '工班日期有調整'
  }
  return scheduleBeyondFinish(schedule, finishOn, today) ? '工班日期有調整，完工日設計師會再跟您確認' : '工班日期有調整，完工日不變'
}
