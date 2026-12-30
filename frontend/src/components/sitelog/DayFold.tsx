import type { StopReason } from '../../api/types.ts'
import { type LaborReport, laborReportsText, stopReasonChoices, stopReasonLabel } from '../../lib/stopDays.ts'
import FieldsFold from '../FieldsFold.tsx'
import { formatDay } from '../../lib/dateText.ts'
import SeenBy from '../SeenBy.tsx'

type Props = {
  day: string
  today: string
  writing: boolean
  dayOffReason: string | null | undefined
  stopped: boolean
  stopReason: StopReason | ''
  laborReports: LaborReport[]
  missing: boolean
  clientReads: boolean
  onDay: (day: string) => void
  onStopped: (stopped: boolean) => void
  onStopReason: (reason: StopReason) => void
}

function DayFold({ day, today, writing, dayOffReason, stopped, stopReason, laborReports, missing, clientReads, onDay, onStopped, onStopReason }: Props) {
  const date = day === '' ? '還沒選日期' : `${day === today ? '今天 ' : ''}${formatDay(day)}`
  const state = stopped ? `停工${stopReason ? `（${stopReasonLabel(stopReason)}）` : ''}` : dayOffReason ? '不施工日' : ''
  return (
    <FieldsFold title="日期與停工" summary={[date, state].filter(Boolean).join('・')} matters={stopped || Boolean(dayOffReason) || (writing && day !== today)} mustShow={missing}>
      <label className="field">
        <span>日期</span>
        <input className="input" type="date" value={day} onChange={(event) => onDay(event.target.value)} />
      </label>
      {dayOffReason && (
        <p className="hint" role="status">
          {day === today ? '今天' : '這天'}是不施工日（{dayOffReason}）
        </p>
      )}
      <label className="checkbox">
        <input type="checkbox" checked={stopped} onChange={(event) => onStopped(event.target.checked)} />
        {day === today || day === '' ? '今天' : '這天'}停工
      </label>
      {stopped && (
        <>
          <span className="hint">
            停工原因
            <SeenBy who={clientReads ? 'client' : 'me'} />
          </span>
          <div className="chip-row" role="group" aria-label="停工原因">
            {stopReasonChoices.map((choice) => (
              <button key={choice.reason} type="button" className={`chip-link${stopReason === choice.reason ? ' chip-link--active' : ''}`} aria-pressed={stopReason === choice.reason} onClick={() => onStopReason(choice.reason)}>
                {choice.label}
              </button>
            ))}
          </div>
          {laborReports.length > 0 && (
            <p className="notice notice--warning" role="status">
              這天師傅回報出工：{laborReportsText(laborReports)}，確定要記停工？（仍可儲存）
            </p>
          )}
        </>
      )}
    </FieldsFold>
  )
}

export default DayFold
