import { Link } from 'react-router'
import type { CaseTabTarget, SiteView } from '../../lib/caseTabs.ts'
import { finalPath } from '../../lib/listEntry.ts'
import { neighborNoticePath } from '../../lib/neighborNoticePath.ts'
import { siteVisitPath } from '../../lib/siteVisitPath.ts'
import { siteWallPath } from '../../lib/siteWallPath.ts'

type Props = { caseId: number; from: SiteView; printable: boolean; onShowTab: (tab: CaseTabTarget) => void }

function SiteShortcuts({ caseId, from, printable, onShowTab }: Props) {
  return (
    <div className="site-shortcuts" role="group" aria-label="工地要看的設計">
      {printable && <Link to={siteVisitPath(caseId)}>到場清單</Link>}
      <button type="button" onClick={() => onShowTab('documents')}>
        圖面
      </button>
      <button type="button" onClick={() => onShowTab('selections')}>
        選材叫料
      </button>
      <Link to={finalPath(caseId, from)}>
        定案總覽
      </Link>
      {printable && <Link to={siteWallPath(caseId, from)}>印施工單</Link>}
      {printable && <Link to={neighborNoticePath(caseId)}>鄰居公告</Link>}
    </div>
  )
}

export default SiteShortcuts
