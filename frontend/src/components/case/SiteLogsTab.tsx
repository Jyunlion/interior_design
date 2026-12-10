import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { api, errorMessage, photoUrl } from '../../api/client.ts'
import type { Case, SiteLog } from '../../api/types.ts'
import ErrorText from '../ErrorText.tsx'
import ShareActions from '../ShareActions.tsx'

function SiteLogsTab({ caseData }: { caseData: Case }) {
  const [logs, setLogs] = useState<SiteLog[]>([])
  const [pendingDigests, setPendingDigests] = useState(0)
  const [progressToken, setProgressToken] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    api
      .listSiteLogs(caseData.id)
      .then(setLogs)
      .catch((failure) => setError(errorMessage(failure)))
    api
      .listLineDays(caseData.id)
      .then((days) => setPendingDigests(days.filter((day) => day.digest?.status === 'draft').length))
      .catch(() => undefined)
  }, [caseData.id])

  async function handleProgressLink() {
    try {
      const link = await api.progressLink(caseData.id)
      setProgressToken(link.token)
    } catch (failure) {
      setError(errorMessage(failure))
    }
  }

  async function handleRevoke() {
    try {
      await api.revokeShareLink(progressToken)
      setProgressToken('')
    } catch (failure) {
      setError(errorMessage(failure))
    }
  }

  return (
    <section className="stack">
      <ErrorText message={error} />
      <Link className="button button--primary button--block" to={`/cases/${caseData.id}/site-logs/new`}>
        新增今日日誌
      </Link>
      <Link className="button button--secondary button--block" to={`/cases/${caseData.id}/line`}>
        LINE 對話整理{pendingDigests > 0 ? `（${pendingDigests} 天待確認）` : ''}
      </Link>
      {progressToken ? (
        <ShareActions
          token={progressToken}
          message={`${caseData.clientName || '您好'}，「${caseData.name}」施工進度與付款紀錄都在這裡：`}
          onRevoke={handleRevoke}
        />
      ) : (
        <button type="button" className="button button--secondary button--block" onClick={handleProgressLink}>
          產生業主進度連結
        </button>
      )}
      {logs.length === 0 && <p className="muted">還沒有施工日誌。</p>}
      <ul className="list">
        {logs.map((log) => (
          <li key={log.id} className="card stack">
            <div className="row">
              <strong>{log.logDate}</strong>
              {log.concealedWork && <span className="badge badge--warning">隱蔽工程</span>}
            </div>
            <p className="pre-wrap">{log.summary}</p>
            {log.photoIds.length > 0 && (
              <div className="photo-grid">
                {log.photoIds.map((id) => (
                  <a key={id} href={photoUrl(id)} target="_blank" rel="noreferrer">
                    <img src={photoUrl(id)} alt={`${log.logDate} 施工照片`} loading="lazy" />
                  </a>
                ))}
              </div>
            )}
          </li>
        ))}
      </ul>
    </section>
  )
}

export default SiteLogsTab
