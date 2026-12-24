import { Link } from 'react-router'
import type { CaseTabTarget, SiteView } from '../../lib/caseTabs.ts'
import { finalPath } from '../../lib/listEntry.ts'

type Props = { caseId: number; from: SiteView; onShowTab: (tab: CaseTabTarget) => void }

function SiteShortcuts({ caseId, from, onShowTab }: Props) {
  return (
    <div className="site-shortcuts" role="group" aria-label="工地要看的設計">
      <button type="button" className="chip-link" onClick={() => onShowTab('documents')}>
        圖面
      </button>
      <button type="button" className="chip-link" onClick={() => onShowTab('selections')}>
        選材叫料
      </button>
      <Link className="chip-link" to={finalPath(caseId, from)}>
        定案總覽
      </Link>
    </div>
  )
}

export default SiteShortcuts
