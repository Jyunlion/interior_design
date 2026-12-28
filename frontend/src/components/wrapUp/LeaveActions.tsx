import { wrapUpApi } from '../../api/wrapUp.ts'
import type { RowTools } from './WrapUpRow.tsx'

function LeaveActions({ caseId, caseName, tools: { busy, act } }: { caseId: number; caseName: string; tools: RowTools }) {
  return (
    <div className="wrap-row__actions">
      <button
        type="button"
        className="button button--secondary"
        aria-label={`我確認過了：${caseName}`}
        disabled={busy}
        onClick={() =>
          act(async () => {
            await wrapUpApi.checkSite(caseId)
            return { text: `${caseName}的水、電、門我確認過了`, undo: () => wrapUpApi.uncheckSite(caseId) }
          })
        }
      >
        我確認過了
      </button>
    </div>
  )
}

export default LeaveActions
