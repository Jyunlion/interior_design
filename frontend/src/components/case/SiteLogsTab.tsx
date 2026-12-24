import { Suspense, useEffect, useState } from 'react'
import { Link, useLocation } from 'react-router'
import { api, casePhotosUrl, errorMessage, photoUrl, thumbUrl } from '../../api/client.ts'
import type { Case, SiteLog } from '../../api/types.ts'
import { todayInTaipei } from '../../lib/format.ts'
import { shareUrl } from '../../lib/share.ts'
import { formatPlanDay } from '../../lib/plannedDates.ts'
import { isAutoStopSummary, stopReasonLabel } from '../../lib/stopDays.ts'
import { revealWhenSettled } from '../../lib/reveal.ts'
import { isSiteLogHash, siteLogAnchor } from '../../lib/siteLogs.ts'
import type { ProgressLink } from '../../lib/useProgressLink.ts'
import { useWhenRecorded } from '../../lib/recorded.ts'
import { weeklyReport } from '../../lib/weeklyReport.ts'
import ActionBar from '../ActionBar.tsx'
import ErrorText from '../ErrorText.tsx'
import ConcealedPhotos from './ConcealedPhotos.tsx'
import { SpotStrip } from './lazyTabs.ts'
import { useConcealedPhotos } from './useConcealedPhotos.ts'
import { useLoaded } from '../../lib/useLoaded.ts'
import LineShareLink from '../LineShareLink.tsx'
import KeepPhoto, { KeepPhotoNotice } from '../KeepPhoto.tsx'
import { lazyPage } from '../../lib/lazyPage.ts'
import { useKeptPhotos } from '../../lib/useKeptPhotos.ts'
import { usePhotoViewing } from '../../lib/usePhotoViewing.ts'

const SiteLogViewer = lazyPage(() => import('./SiteLogViewer.tsx'))

function SiteLogsTab({ caseData, progressLink }: { caseData: Case; progressLink: ProgressLink }) {
  const [logs, setLogs] = useState<SiteLog[]>([])
  const scheduleInfo = useLoaded(`schedule:${caseData.id}`, () => api.listCaseSchedule(caseData.id))
  const clientTodosInfo = useLoaded(`client-todos:${caseData.id}`, () => api.clientTodos(caseData.id))
  const clientTodos = clientTodosInfo.value ?? []
  const [pendingDigests, setPendingDigests] = useState(0)
  const [error, setError] = useState('')
  const concealed = useConcealedPhotos(caseData.id)
  const [recorded, setRecorded] = useState(0)
  useWhenRecorded(caseData.id, () => setRecorded((count) => count + 1))
  const kept = useKeptPhotos(caseData.id)
  const viewing = usePhotoViewing()

  useEffect(() => {
    api
      .listSiteLogs(caseData.id)
      .then(setLogs)
      .catch((failure) => setError(errorMessage(failure)))
    api
      .listLineDays(caseData.id)
      .then((days) => setPendingDigests(days.filter((day) => day.digest?.status === 'draft').length))
      .catch(() => undefined)
  }, [caseData.id, recorded])

  const { hash } = useLocation()
  const loaded = logs.length > 0
  useEffect(() => {
    const written = loaded && isSiteLogHash(hash) ? document.getElementById(hash.slice(1)) : null
    return written ? revealWhenSettled(written) : undefined
  }, [loaded, hash])

  const hasProgressLogs = logs.some((log) => !log.fromIntake)
  const reportUrl = progressLink.token ? shareUrl(progressLink.token) : undefined
  const needsReportLink = clientTodos.length > 0 && !progressLink.token

  return (
    <section className="stack">
      <ErrorText message={error} />
      <div className="button-row button-row--split">
        <Link className="button button--secondary button--small" to={`/cases/${caseData.id}/line`}>
          LINE 對話整理{pendingDigests > 0 ? `（${pendingDigests} 天待確認）` : ''}
        </Link>
        {!progressLink.shown && (
          <button type="button" className="button button--quiet button--small" onClick={() => void progressLink.show()}>
            傳進度連結
          </button>
        )}
      </div>
      {hasProgressLogs && needsReportLink && (
        <button type="button" className="button button--line button--block" onClick={() => void progressLink.prepare()}>
          準備本週進度（含待您處理 {clientTodos.length} 項）
        </button>
      )}
      {hasProgressLogs && !needsReportLink && (
        <LineShareLink
          className="button button--line button--block"
          needs={[scheduleInfo, clientTodosInfo]}
          message={weeklyReport(caseData, logs, scheduleInfo.value ?? [], todayInTaipei(), { todos: clientTodos, progressUrl: reportUrl })}
        >
          {`本週進度傳 LINE 給業主${clientTodos.length > 0 ? `（含待您處理 ${clientTodos.length} 項）` : ''}`}
        </LineShareLink>
      )}
      <Suspense>
        <SpotStrip caseData={caseData} />
      </Suspense>
      <ConcealedPhotos groups={concealed} hint="封起來之前拍的，依項目分組。業主只看得到帶進日誌的照片。" />
      {logs.length === 0 && !error && <p className="empty">還沒有施工日誌。每天收工前花一分鐘記下進度與照片，日後對帳和保固都用得到。</p>}
      {logs.length > 0 && (
        <ul className="group">
          {logs.map((log) => (
            <li key={log.id} id={siteLogAnchor(log.id)} className="group__item">
              <div className="row">
                <span>
                  <strong>{formatPlanDay(log.logDate)}</strong>{' '}
                  {log.concealedWork && <span className="badge badge--warning">隱蔽工程</span>}{' '}
                  {log.stopReason && <span className="badge">停工：{stopReasonLabel(log.stopReason)}</span>}{' '}
                  {log.fromIntake && <span className="badge">需求調查附件，不列入業主看的進度</span>}
                </span>
                <Link
                  className="button button--quiet button--small"
                  to={`/cases/${caseData.id}/site-logs/${log.id}/edit`}
                  aria-label={`編輯 ${log.logDate} 日誌`}
                >
                  編輯
                </Link>
              </div>
              {!isAutoStopSummary(log) && <p className="pre-wrap">{log.summary}</p>}
              {log.photoIds.length > 0 && (
                <div className="photo-grid">
                  {log.photoIds.map((id, index) => (
                    <span key={id} className="keep-photo-spot">
                      <button type="button" onClick={() => viewing.open(id)}>
                        <img src={thumbUrl(photoUrl(id))} alt={`${log.logDate} 施工照片`} loading="lazy" />
                      </button>
                      <KeepPhoto kept={kept} photoId={id} label={`${log.logDate} 照片 ${index + 1}`} />
                    </span>
                  ))}
                </div>
              )}
              <KeepPhotoNotice kept={kept} photoIds={log.photoIds} />
            </li>
          ))}
        </ul>
      )}
      {(concealed.length > 0 || logs.some((log) => log.photoIds.length > 0)) && (
        <a className="button button--quiet button--small" href={casePhotosUrl(caseData.id)} download>
          下載全部照片（zip）
        </a>
      )}
      {viewing.viewed > 0 && (
        <Suspense>
          <SiteLogViewer caseData={caseData} logs={logs} viewed={viewing.viewed} onClose={viewing.close} />
        </Suspense>
      )}
      <ActionBar>
        <Link className="button button--primary" to={`/cases/${caseData.id}/site-logs/new`}>
          寫今日日誌
        </Link>
      </ActionBar>
    </section>
  )
}

export default SiteLogsTab
