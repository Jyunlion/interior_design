import { Suspense, useEffect, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router'
import { casePageApi } from '../../api/casePage.ts'
import type { Case } from '../../api/types.ts'
import { weeklySentText } from '../../lib/caseSummaryAlerts.ts'
import type { CaseTabTarget, SiteView } from '../../lib/caseTabs.ts'
import { siteVisitPath } from '../../lib/siteVisitPath.ts'
import type { ProgressLink } from '../../lib/useProgressLink.ts'
import { SpotStrip } from './lazyTabs.ts'
import SiteMore from './SiteMore.tsx'
import '../../styles/site-tools.css'

type Props = { caseData: Case; view: SiteView; progressLink: ProgressLink; onShowTab: (tab: CaseTabTarget) => void }

type Panel = 'spots' | 'more'

const shapes = {
  visit: 'M8.5 5H5.5v16h13V5h-3M8.5 3h7v4h-7zM8.5 13.8l2.3 2.3 4.7-5',
  drawings: 'M4 4h16v16H4zM4 13h7M11 4v5M11 13v3M15 20v-4M20 12h-5',
  materials: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7zM4 11l7-7M13 20l7-7',
  weekly: 'M4 6h16v14H4zM4 10.5h16M8.5 3.5V8M15.5 3.5V8M8 15.2h5M16 15.2h.1',
  more: 'M5 12h.1M12 12h.1M19 12h.1',
} as const

function ToolIcon({ shape }: { shape: keyof typeof shapes }) {
  return (
    <svg className={`site-tools__icon${shape === 'more' ? ' site-tools__icon--dots' : ''}`} viewBox="0 0 24 24" aria-hidden="true">
      <path d={shapes[shape]} />
    </svg>
  )
}

function openPanel(state: unknown): Panel | undefined {
  return (state as { siteTool?: Panel } | null)?.siteTool
}

function SiteTools({ caseData, view, progressLink, onShowTab }: Props) {
  const { pathname, search, hash, state } = useLocation()
  const navigate = useNavigate()
  const [pendingDigests, setPendingDigests] = useState(0)
  const shown = openPanel(state)
  const { id: caseId, archivedAt, acceptedAt } = caseData
  const lastWeekly = weeklySentText(caseData.summary)
  const waitingDigests = pendingDigests > 0 ? `${pendingDigests} 天待確認` : ''

  useEffect(() => {
    casePageApi
      .listLineDays(caseId)
      .then((days) => setPendingDigests(days.filter((day) => day.digest?.status === 'draft').length))
      .catch(() => undefined)
  }, [caseId])

  function show(panel: Panel | undefined) {
    void navigate({ pathname, search, hash }, { replace: true, state: { ...(state as object | null), siteTool: panel } })
  }

  return (
    <div className="site-tools">
      <div className="site-tools__row" role="group" aria-label="工地工具">
        {!archivedAt && !acceptedAt && (
          <Link to={siteVisitPath(caseId)}>
            <ToolIcon shape="visit" />
            到場清單
          </Link>
        )}
        <button type="button" onClick={() => onShowTab('documents')}>
          <ToolIcon shape="drawings" />
          圖面
        </button>
        <button type="button" onClick={() => onShowTab('selections')}>
          <ToolIcon shape="materials" />
          選材叫料
        </button>
        {!archivedAt && (
          <Link to={`/cases/${caseId}/weekly`} aria-label="準備本週進度">
            <ToolIcon shape="weekly" />
            本週進度
          </Link>
        )}
        <button type="button" aria-expanded={shown !== undefined} onClick={() => show(shown ? undefined : 'more')}>
          <ToolIcon shape="more" />
          更多
          {waitingDigests && <span className="site-tools__dot" role="img" aria-label={`LINE 對話 ${waitingDigests}`} />}
        </button>
      </div>
      {shown === 'spots' && (
        <Suspense>
          <SpotStrip caseData={caseData} />
        </Suspense>
      )}
      {shown === 'more' && <SiteMore caseData={caseData} view={view} progressLink={progressLink} waitingDigests={waitingDigests} onShowSpots={() => show('spots')} />}
      {view === 'logs' && !archivedAt && lastWeekly && <p className="site-tools__note muted">本週進度{lastWeekly}</p>}
    </div>
  )
}

export default SiteTools
