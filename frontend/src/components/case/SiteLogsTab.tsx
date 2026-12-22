import { useEffect, useState } from 'react'
import { Link, useLocation } from 'react-router'
import { api, casePhotosUrl, errorMessage, photoUrl, thumbUrl } from '../../api/client.ts'
import type { Case, ClientTodo, CrewAssignment, SiteLog } from '../../api/types.ts'
import { progressMessage } from '../../lib/clientMessages.ts'
import { todayInTaipei } from '../../lib/format.ts'
import { lineShareUrl, shareUrl } from '../../lib/share.ts'
import { formatPlanDay } from '../../lib/plannedDates.ts'
import { isAutoStopSummary, stopReasonLabel } from '../../lib/stopDays.ts'
import { revealWhenSettled } from '../../lib/reveal.ts'
import { isSiteLogHash, siteLogAnchor } from '../../lib/siteLogs.ts'
import { weeklyReport } from '../../lib/weeklyReport.ts'
import ActionBar from '../ActionBar.tsx'
import ErrorText from '../ErrorText.tsx'
import ShareActions from '../ShareActions.tsx'
import ConcealedPhotos from './ConcealedPhotos.tsx'
import { useConcealedPhotos } from './useConcealedPhotos.ts'

function SiteLogsTab({ caseData }: { caseData: Case }) {
  const [logs, setLogs] = useState<SiteLog[]>([])
  const [assignments, setAssignments] = useState<CrewAssignment[]>([])
  const [pendingDigests, setPendingDigests] = useState(0)
  const [progressToken, setProgressToken] = useState('')
  const [reportToken, setReportToken] = useState('')
  const [clientTodos, setClientTodos] = useState<ClientTodo[]>([])
  const [error, setError] = useState('')
  const concealed = useConcealedPhotos(caseData.id)

  useEffect(() => {
    api
      .listSiteLogs(caseData.id)
      .then(setLogs)
      .catch((failure) => setError(errorMessage(failure)))
    api
      .listCaseSchedule(caseData.id)
      .then(setAssignments)
      .catch(() => undefined)
    api
      .listLineDays(caseData.id)
      .then((days) => setPendingDigests(days.filter((day) => day.digest?.status === 'draft').length))
      .catch(() => undefined)
    api
      .clientTodos(caseData.id)
      .then(setClientTodos)
      .catch(() => undefined)
  }, [caseData.id])

  const { hash } = useLocation()
  const loaded = logs.length > 0
  useEffect(() => {
    const written = loaded && isSiteLogHash(hash) ? document.getElementById(hash.slice(1)) : null
    return written ? revealWhenSettled(written) : undefined
  }, [loaded, hash])

  async function handleProgressLink() {
    try {
      const link = await api.progressLink(caseData.id)
      setProgressToken(link.token)
    } catch (failure) {
      setError(errorMessage(failure))
    }
  }

  async function handlePrepareReport() {
    try {
      const link = await api.progressLink(caseData.id)
      setReportToken(link.token)
      setError('')
    } catch (failure) {
      setError(errorMessage(failure))
    }
  }

  async function handleRevoke() {
    try {
      await api.revokeShareLink(progressToken)
      setProgressToken('')
      setReportToken('')
    } catch (failure) {
      setError(errorMessage(failure))
    }
  }

  const hasProgressLogs = logs.some((log) => !log.fromIntake)
  const linkToken = progressToken || reportToken
  const reportUrl = linkToken ? shareUrl(linkToken) : undefined
  const needsReportLink = clientTodos.length > 0 && !linkToken

  return (
    <section className="stack">
      <ErrorText message={error} />
      <div className="button-row button-row--split">
        <Link className="button button--secondary button--small" to={`/cases/${caseData.id}/line`}>
          LINE 對話整理{pendingDigests > 0 ? `（${pendingDigests} 天待確認）` : ''}
        </Link>
        {!progressToken && (
          <button type="button" className="button button--secondary button--small" onClick={handleProgressLink}>
            業主進度連結
          </button>
        )}
      </div>
      {progressToken && (
        <ShareActions
          reveal
          token={progressToken}
          title="業主進度連結"
          message={progressMessage(caseData)}
          onRevoke={handleRevoke}
        />
      )}
      {hasProgressLogs && needsReportLink && (
        <button type="button" className="button button--line button--block" onClick={handlePrepareReport}>
          準備本週進度（含待您處理 {clientTodos.length} 項）
        </button>
      )}
      {hasProgressLogs && !needsReportLink && (
        <a
          className="button button--line button--block"
          href={lineShareUrl(weeklyReport(caseData, logs, assignments, todayInTaipei(), { todos: clientTodos, progressUrl: reportUrl }))}
          target="_blank"
          rel="noreferrer"
        >
          本週進度傳 LINE 給業主{clientTodos.length > 0 ? `（含待您處理 ${clientTodos.length} 項）` : ''}
        </a>
      )}
      <ConcealedPhotos groups={concealed} hint="封起來之前拍的，依項目分組。業主只看得到帶進日誌的照片。" />
      {logs.length === 0 && <p className="empty">還沒有施工日誌。每天收工前花一分鐘記下進度與照片，日後對帳和保固都用得到。</p>}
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
                  {log.photoIds.map((id) => (
                    <a key={id} href={photoUrl(id)} target="_blank" rel="noreferrer">
                      <img src={thumbUrl(photoUrl(id))} alt={`${log.logDate} 施工照片`} loading="lazy" />
                    </a>
                  ))}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      {(concealed.length > 0 || logs.some((log) => log.photoIds.length > 0)) && (
        <a className="button button--quiet button--small" href={casePhotosUrl(caseData.id)} download>
          下載全部照片（zip）
        </a>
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
