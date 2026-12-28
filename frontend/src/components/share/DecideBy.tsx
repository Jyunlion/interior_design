import type { OpenDecision, SelectionDecision } from '../../api/types.ts'
import { todayInTaipei } from '../../lib/format.ts'
import { orderFirst } from '../../lib/decideText.ts'
import '../../styles/selection-decisions.css'
import { formatDay } from '../../lib/dateText.ts'
import { selectionTitle } from '../../lib/selectionDecisions.ts'

type Decision = Pick<SelectionDecision, 'by' | 'changedFrom'>

function Day({ day }: { day: string }) {
  return <span className="decide-by__day">{formatDay(day)}</span>
}

function DayMoved({ says, from, to }: { says: string; from: string; to: string }) {
  return (
    <>
      {says}，<Day day={from} />
      改成 <Day day={to} />
    </>
  )
}

function DecideBy({ item, decision: { by, changedFrom }, ownPurchase = false }: { item: string; decision: Decision; ownPurchase?: boolean }) {
  if (!by) {
    return changedFrom ? (
      <p className="decide-by">
        {changedFrom < todayInTaipei() ? (
          '原本的決定期限取消了，不用趕'
        ) : (
          <>
            原本請您在 <Day day={changedFrom} />
            前決定，這個日期取消了
          </>
        )}
      </p>
    ) : null
  }
  const passed = by < todayInTaipei()
  return (
    <p className="decide-by">
      {passed ? (
        ownPurchase ? `${item}要留時間買，麻煩您先選這項` : `${item}${orderFirst}`
      ) : (
        <>
          請在 <Day day={by} />
          前決定，{ownPurchase ? `才來得及買${item}` : `${item}要先訂貨`}
        </>
      )}
      {changedFrom && !passed && (
        <span className="decide-by__change">
          <DayMoved says="日期改了" from={changedFrom} to={by} />
        </span>
      )}
    </p>
  )
}

export function NextDecision({ decision, count }: { decision: OpenDecision; count: number }) {
  const { by, changedFrom } = decision
  const passed = by < todayInTaipei()
  return (
    <span className="decide-by">
      <strong>{selectionTitle(decision)}</strong>
      {count > 1 && <span className="decide-by__more">還有 {count - 1} 項</span>}
      <span className="decide-by__when">
        {passed ? (
          orderFirst
        ) : (
          <>
            請在 <Day day={by} />
            前決定，要先訂貨
          </>
        )}
      </span>
      {changedFrom && !passed && by < changedFrom && (
        <span className="decide-by__change">
          <DayMoved says="日期提前了" from={changedFrom} to={by} />
        </span>
      )}
    </span>
  )
}

export default DecideBy
