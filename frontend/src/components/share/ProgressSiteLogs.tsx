import { sharePhotoUrl, thumbUrl } from '../../api/client.ts'
import type { SiteLog } from '../../api/types.ts'
import { formatPlanDay } from '../../lib/plannedDates.ts'
import { isAutoStopSummary, stopReasonLabel } from '../../lib/stopDays.ts'

function LogList({ token, logs }: { token: string; logs: SiteLog[] }) {
  return (
    <ul className="group">
      {logs.map((log) => (
        <li key={log.id} className="group__item">
          <strong>{formatPlanDay(log.logDate)}</strong>
          {log.stopReason && <span className="badge client-log__stop">停工：{stopReasonLabel(log.stopReason)}</span>}
          {!isAutoStopSummary(log) && <p className="pre-wrap">{log.summary}</p>}
          {log.photoIds.length > 0 && (
            <div className="photo-grid">
              {log.photoIds.map((id) => (
                <a key={id} href={sharePhotoUrl(token, id)} target="_blank" rel="noreferrer">
                  <img src={thumbUrl(sharePhotoUrl(token, id))} alt={`${log.logDate} 施工照片`} loading="lazy" />
                </a>
              ))}
            </div>
          )}
        </li>
      ))}
    </ul>
  )
}

function ProgressSiteLogs({ token, logs }: { token: string; logs: SiteLog[] }) {
  const [latest, ...older] = logs
  return (
    <section className="stack" aria-labelledby="site-logs-title">
      <h2 id="site-logs-title">施工日誌</h2>
      {latest ? <LogList token={token} logs={[latest]} /> : <p className="empty">尚無日誌。</p>}
      {older.length > 0 && (
        <details className="client-fold__list">
          <summary>更早的日誌 {older.length} 篇</summary>
          <LogList token={token} logs={older} />
        </details>
      )}
    </section>
  )
}

export default ProgressSiteLogs
