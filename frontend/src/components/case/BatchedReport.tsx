import type { TransferReport } from '../../api/types.ts'
import { formatMoney } from '../../lib/format.ts'
import { revealTransferBatch } from '../../lib/sharedTransfer.ts'

function BatchedReport({ report }: { report: TransferReport }) {
  return (
    <div className="transfer-report stack" role="group" aria-label="業主匯款回報">
      <span>
        業主一次匯 {formatMoney(report.batchTotal ?? report.amount)}，這期算 {formatMoney(report.amount)}
      </span>
      <div className="button-row">
        <button type="button" className="button button--secondary button--small" onClick={() => revealTransferBatch(report)}>
          去確認這筆匯款
        </button>
      </div>
    </div>
  )
}

export default BatchedReport
