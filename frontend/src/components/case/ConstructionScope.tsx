import type { AddedWork, Case } from '../../api/types.ts'
import { formatShortDateTime } from '../../lib/format.ts'
import { unscheduledLine } from '../../lib/progressStage.ts'
import { casesApi } from '../../api/cases.ts'

type Props = { caseData: Pick<Case, 'id' | 'stage' | 'unscheduledTrades' | 'constructionFinishedAt'>; added?: AddedWork[]; run: (action: () => Promise<unknown>) => Promise<boolean> }

export function AddedAfterDone({ caseId, added, run }: { caseId: number; added: AddedWork[]; run: Props['run'] }) {
  return (
    <section className="notice notice--warning stack" aria-label="做完後又追加的工種">
      <p>
        <strong>做完又追加，還沒排師傅</strong>
      </p>
      {added.map(({ trade, changeOrders }) => (
        <div key={trade} className="row">
          <span>
            {trade}（變更單 #{changeOrders.join('、#')}）
          </span>
          <button type="button" className="button button--secondary button--small" aria-label={`${trade}不用再排`} onClick={() => void run(() => casesApi.setNoVisitNeeded(caseId, trade))}>
            不用再排
          </button>
        </div>
      ))}
      <p className="hint">在下面排一組進場日，或把追加寫進師傅的發包單，這則提醒就會消失。已經順手做完的，按「不用再排」。</p>
    </section>
  )
}

function ConstructionScope({ caseData, added = [], run }: Props) {
  return (
    <>
      {added.length > 0 && <AddedAfterDone caseId={caseData.id} added={added} run={run} />}
      <NeverScheduled caseData={caseData} added={added} run={run} />
    </>
  )
}

export function NeverScheduled({ caseData, added = [], run }: Props) {
  const { id, stage, constructionFinishedAt } = caseData
  const unscheduledTrades = (caseData.unscheduledTrades ?? []).filter((trade) => !added.some((work) => work.trade === trade))
  if (stage?.phase === 'unscheduled' && unscheduledTrades.length > 0) {
    return (
      <section className="notice notice--warning stack" aria-label="還沒排的工種">
        <p>
          <strong>{unscheduledLine(unscheduledTrades)}：</strong>
          {unscheduledTrades.join('、')}
        </p>
        <p className="hint">這些是業主確認過的報價單和變更單裡的工種。不用工班的話，按下面的按鈕，業主會看到「已完工，等待驗收」。</p>
        <div className="button-row">
          <button type="button" className="button button--secondary button--small" onClick={() => void run(() => casesApi.setConstructionFinished(id, true))}>
            不用再排，工程都做完了
          </button>
        </div>
      </section>
    )
  }
  if (stage?.phase === 'finished' && constructionFinishedAt) {
    return (
      <div className="row">
        <p className="muted">你在 {formatShortDateTime(constructionFinishedAt)} 說工程都做完了</p>
        <button type="button" className="button button--quiet button--small" onClick={() => void run(() => casesApi.setConstructionFinished(id, false))}>
          取消
        </button>
      </div>
    )
  }
  return null
}

export default ConstructionScope
