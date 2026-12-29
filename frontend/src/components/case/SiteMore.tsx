import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { casePageApi } from '../../api/casePage.ts'
import { casePhotosUrl } from '../../api/exportUrls.ts'
import type { Case } from '../../api/types.ts'
import type { SiteView } from '../../lib/caseTabs.ts'
import { finalPath } from '../../lib/listEntry.ts'
import { neighborNoticePath } from '../../lib/neighborNoticePath.ts'
import { siteWallPath } from '../../lib/siteWallPath.ts'
import { useLoaded } from '../../lib/useLoaded.ts'
import type { ProgressLink } from '../../lib/useProgressLink.ts'
import ConcealedPhotos from './ConcealedPhotos.tsx'
import { useConcealedPhotos } from './useConcealedPhotos.ts'

type Props = { caseData: Case; view: SiteView; progressLink: ProgressLink; waitingDigests: string; onShowSpots: () => void }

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

function SiteMore({ caseData, view, progressLink, waitingDigests, onShowSpots }: Props) {
  const caseId = caseData.id
  const onSite = !caseData.archivedAt && !caseData.acceptedAt
  const concealed = useConcealedPhotos(caseId)
  const logs = useLoaded(`site-logs:${caseId}`, () => casePageApi.listSiteLogs(caseId))
  const hasPhotos = concealed.length > 0 || (logs.value ?? []).some((log) => log.photoIds.length > 0)
  return (
    <>
      <ul className="group site-tools__more">
        <li>
          <button type="button" className="group__link" onClick={onShowSpots}>
            <RowText title="同角度拍照" />
          </button>
        </li>
        <li>
          <Link className="group__link" to={finalPath(caseId, view)}>
            <RowText title="定案總覽" />
          </Link>
        </li>
        <li>
          <Link className="group__link" to={`/cases/${caseId}/line`}>
            <RowText title="LINE 對話整理" detail={waitingDigests} />
          </Link>
        </li>
        {!progressLink.shown && (
          <li>
            <button type="button" className="group__link" onClick={() => void progressLink.show()}>
              <RowText title="傳進度連結" />
            </button>
          </li>
        )}
        {onSite && (
          <li>
            <Link className="group__link" to={siteWallPath(caseId, view)}>
              <RowText title="印施工單貼工地" />
            </Link>
          </li>
        )}
        {onSite && (
          <li>
            <Link className="group__link" to={neighborNoticePath(caseId)}>
              <RowText title="給鄰居的施工公告" />
            </Link>
          </li>
        )}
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
  )
}

export default SiteMore
