import type { OpenDecision, SelectionDecision } from '../../api/types.ts'
import { todayInTaipei } from '../../lib/format.ts'
import { monthDay } from '../../lib/moneyLineState.ts'
import { formatDay } from '../../lib/schedule.ts'
import { selectionTitle } from '../../lib/selections.ts'
import '../../styles/selection-decisions.css'

type Decision = Pick<SelectionDecision, 'by' | 'changedFrom'>

function Day({ day }: { day: string }) {
  return <span className="decide-by__day">{formatDay(day)}</span>
}

function DecideText({ decision: { by, changedFrom }, reason }: { decision: Decision; reason: string }) {
  if (!by) {
    return changedFrom ? (
      <>
        原本請您在 <Day day={changedFrom} />
        前決定，這個日期取消了
      </>
    ) : null
  }
  const passed = by < todayInTaipei()
  return (
    <>
      {passed ? '最好在 ' : '請在 '}
      <Day day={by} />
      前決定，{reason}
      {passed && '。現在可能會影響進度，請跟設計師說一聲'}
      {changedFrom && (
        <span className="decide-by__change">
          日期改了，原本是 <Day day={changedFrom} />
        </span>
      )}
    </>
  )
}

function DecideBy({ item, decision }: { item: string; decision: Decision }) {
  return (
    <p className="decide-by">
      <DecideText decision={decision} reason={`${item}要先訂貨`} />
    </p>
  )
}

function LaterDecision({ decision: { by, changedFrom } }: { decision: Decision }) {
  if (!by) {
    return changedFrom ? (
      <>
        <Day day={changedFrom} />
        的期限取消了
      </>
    ) : null
  }
  return (
    <>
      <Day day={by} />前
      {changedFrom && (
        <span className="muted decide-by__day">（原本 {monthDay(changedFrom)}）</span>
      )}
    </>
  )
}

export function OpenDecisions({ decisions }: { decisions: OpenDecision[] }) {
  const [first, ...later] = decisions
  return (
    <span className="decide-by__list">
      <span className="decide-by">
        <strong>{selectionTitle(first)}</strong>
        <DecideText decision={first} reason="要先訂貨" />
      </span>
      {later.map((decision) => (
        <span key={selectionTitle(decision)} className="decide-by">
          {selectionTitle(decision)}：<LaterDecision decision={decision} />
        </span>
      ))}
    </span>
  )
}

export default DecideBy
