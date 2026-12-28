import { Link } from 'react-router'
import { drawingSetApi } from '../../api/drawingSet.ts'
import type { WrapUpMissingDrawings } from '../../api/types.ts'
import { drawingSetPath } from '../../lib/casePlaces.ts'
import { drawingsOnLineLabel } from '../../lib/readinessGaps.ts'
import type { RowTools } from './WrapUpRow.tsx'

function DrawingsActions({ missing: { caseId, caseName }, tools: { busy, act } }: { missing: WrapUpMissingDrawings; tools: RowTools }) {
  return (
    <div className="wrap-row__actions">
      <Link className="button button--primary" to={drawingSetPath(caseId)} aria-label={`補圖：${caseName}`}>
        補圖
      </Link>
      <button
        type="button"
        className="button button--secondary"
        aria-label={`${drawingsOnLineLabel}：${caseName}`}
        disabled={busy}
        onClick={() =>
          act(async () => {
            await drawingSetApi.remind(caseId, { off: true })
            return { text: `${caseName}的圖用 LINE 傳，不再提醒缺圖`, undo: () => drawingSetApi.remind(caseId, { off: false }) }
          })
        }
      >
        {drawingsOnLineLabel}
      </button>
    </div>
  )
}

export default DrawingsActions
