import type { FinishChange } from '../../api/types.ts'
import { formatPlanDay } from '../../lib/plannedDates.ts'
import { scheduleBeyondFinish, type ScheduleItem } from '../../lib/scheduleChart.ts'
import FinishChangeList from '../FinishChangeList.tsx'

type FinishChangeSummaryProps = { changes: FinishChange[]; finishOn?: string; schedule?: ScheduleItem[]; today?: string }

function ScheduleNote({ schedule, finishOn, today }: { schedule: ScheduleItem[]; finishOn?: string; today: string }) {
  const endsOn = scheduleBeyondFinish(schedule, finishOn, today)
  if (!endsOn) {
    return null
  }
  const [, month, day] = endsOn.split('-').map(Number)
  return <p className="hint">{`目前排程到 ${month}/${day}，設計師會再確認完工日`}</p>
}

function FinishChangeSummary({ changes, finishOn, schedule = [], today = '' }: FinishChangeSummaryProps) {
  const note = <ScheduleNote schedule={schedule} finishOn={finishOn} today={today} />
  if (changes.length === 0) {
    return finishOn && scheduleBeyondFinish(schedule, finishOn, today) ? (
      <section className="stack">
        <p>預計完工 {formatPlanDay(finishOn)}</p>
        {note}
      </section>
    ) : null
  }
  const current = finishOn || changes[changes.length - 1].toOn
  const label = current ? `預計完工 ${formatPlanDay(current)}` : '預計完工日未定'
  return (
    <div className="stack">
      <details className="stack">
        <summary>
          {label}（改過 {changes.length} 次）
        </summary>
        <FinishChangeList changes={changes} />
      </details>
      {note}
    </div>
  )
}

export default FinishChangeSummary
