import { Suspense, type ReactNode } from 'react'
import { Link, useLocation, useNavigate } from 'react-router'
import type { Case, ConcealedPhotoGroup } from '../../api/types.ts'
import { weeklySentText } from '../../lib/caseSummaryAlerts.ts'
import type { CaseTabTarget } from '../../lib/caseTabs.ts'
import { finalPath } from '../../lib/listEntry.ts'
import { neighborNoticePath } from '../../lib/neighborNoticePath.ts'
import { siteVisitPath } from '../../lib/siteVisitPath.ts'
import { siteWallPath } from '../../lib/siteWallPath.ts'
import type { ProgressLink } from '../../lib/useProgressLink.ts'
import ConcealedPhotos from './ConcealedPhotos.tsx'
import { SpotStrip } from './lazyTabs.ts'
import { casePhotosUrl } from '../../api/exportUrls.ts'

type Props = {
  caseData: Case
  progressLink: ProgressLink
  concealed: ConcealedPhotoGroup[]
  hasPhotos: boolean
  pendingDigests: number
  onShowTab: (tab: CaseTabTarget) => void
}

type Panel = 'spots' | 'more'

function openPanel(state: unknown): Panel | undefined {
  return (state as { siteTool?: Panel } | null)?.siteTool
}

function RowText({ title, detail }: { title: string; detail?: ReactNode }) {
  return (
    <>
      <span className="group__title">{title}</span>
      {detail && <span className="muted">{detail}</span>}
      <span className="chevron" aria-hidden="true">
        ›
      </span>
    </>
  )
}

function SiteTools({ caseData, progressLink, concealed, hasPhotos, pendingDigests, onShowTab }: Props) {
  const { pathname, search, hash, state } = useLocation()
  const navigate = useNavigate()
  const shown = openPanel(state)
  const caseId = caseData.id
  const lastWeekly = weeklySentText(caseData.summary)
  const waitingDigests = pendingDigests > 0 ? `${pendingDigests} 天待確認` : ''

  function toggle(panel: Panel) {
    void navigate({ pathname, search, hash }, { replace: true, state: { ...(state as object | null), siteTool: shown === panel ? undefined : panel } })
  }

  return (
    <div className="site-tools">
      <div className="site-tools__row" role="group" aria-label="工地工具">
        {!caseData.archivedAt && !caseData.acceptedAt && <Link to={siteVisitPath(caseId)}>到場清單</Link>}
        <button type="button" onClick={() => onShowTab('documents')}>
          圖面
        </button>
        <button type="button" aria-expanded={shown === 'spots'} onClick={() => toggle('spots')}>
          同角度拍照
        </button>
        {!caseData.archivedAt && (
          <Link to={`/cases/${caseId}/weekly`} aria-label="準備本週進度">
            本週進度
          </Link>
        )}
        <button type="button" aria-expanded={shown === 'more'} onClick={() => toggle('more')}>
          更多
          {waitingDigests && <span className="site-tools__dot" role="img" aria-label={`LINE 對話 ${waitingDigests}`} />}
        </button>
      </div>
      {!caseData.archivedAt && lastWeekly && <p className="site-tools__note muted">本週進度{lastWeekly}</p>}
      {shown === 'spots' && (
        <Suspense>
          <SpotStrip caseData={caseData} />
        </Suspense>
      )}
      {shown === 'more' && (
        <>
          <ul className="group site-tools__more">
            {!caseData.archivedAt && !caseData.acceptedAt && (
              <li>
                <Link className="group__link" to={siteWallPath(caseId, 'logs')}>
                  <RowText title="印施工單貼工地" />
                </Link>
              </li>
            )}
            {!caseData.archivedAt && !caseData.acceptedAt && (
              <li>
                <Link className="group__link" to={neighborNoticePath(caseId)}>
                  <RowText title="給鄰居的施工公告" />
                </Link>
              </li>
            )}
            {!progressLink.shown && (
              <li>
                <button type="button" className="group__link" onClick={() => void progressLink.show()}>
                  <RowText title="傳進度連結" />
                </button>
              </li>
            )}
            <li>
              <Link className="group__link" to={`/cases/${caseId}/line`}>
                <RowText title="LINE 對話整理" detail={waitingDigests} />
              </Link>
            </li>
            <li>
              <button type="button" className="group__link" onClick={() => onShowTab('selections')}>
                <RowText title="選材叫料" />
              </button>
            </li>
            <li>
              <Link className="group__link" to={finalPath(caseId, 'logs')}>
                <RowText title="定案總覽" />
              </Link>
            </li>
            {hasPhotos && (
              <li>
                <a className="group__link" href={casePhotosUrl(caseId)} download>
                  <RowText title="下載全部照片（zip）" />
                </a>
              </li>
            )}
          </ul>
          <ConcealedPhotos groups={concealed} hint="封起來之前拍的，依項目分組。業主只看得到帶進日誌的照片。" />
        </>
      )}
    </div>
  )
}

export default SiteTools
