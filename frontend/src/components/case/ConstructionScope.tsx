import type { Case } from '../../api/types.ts'
import { api } from '../../api/client.ts'
import { formatShortDateTime } from '../../lib/format.ts'
import { unscheduledLine } from '../../lib/progressStage.ts'

type Props = { caseData: Pick<Case, 'id' | 'stage' | 'unscheduledTrades' | 'constructionFinishedAt'>; run: (action: () => Promise<unknown>) => Promise<boolean> }

function ConstructionScope({ caseData, run }: Props) {
  const { id, stage, unscheduledTrades = [], constructionFinishedAt } = caseData
  if (stage?.phase === 'unscheduled') {
    return (
      <section className="notice notice--warning stack" aria-label="還沒排的工種">
        <p>
          <strong>{unscheduledLine(unscheduledTrades)}：</strong>
          {unscheduledTrades.join('、')}
        </p>
        <p className="hint">這些是業主確認過的報價單和變更單裡的工種。不用工班的話，按下面的按鈕，業主會看到「已完工，等待驗收」。</p>
        <div className="button-row">
          <button type="button" className="button button--secondary button--small" onClick={() => void run(() => api.setConstructionFinished(id, true))}>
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
        <button type="button" className="button button--quiet button--small" onClick={() => void run(() => api.setConstructionFinished(id, false))}>
          取消
        </button>
      </div>
    )
  }
  return null
}

export default ConstructionScope
