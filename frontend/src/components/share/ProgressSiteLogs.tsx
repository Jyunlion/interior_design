import type { SiteLog } from '../../api/types.ts'
import { formatPlanDay } from '../../lib/plannedDates.ts'
import { latestSitePhotos, type SitePhoto } from '../../lib/progressPhotos.ts'
import { isAutoStopSummary, stopReasonLabel } from '../../lib/stopDays.ts'
import { sharePhotoUrl } from '../../api/shareUrls.ts'
import { thumbUrl } from '../../api/fileUrls.ts'
import { formatDay } from '../../lib/dateText.ts'

type Photos = { token: string; onOpen: (photoId: number) => void }

function PhotoStrip({ token, photos, onOpen }: Photos & { photos: SitePhoto[] }) {
  return (
    <ul className="site-strip" aria-label="最近的工地照片">
      {photos.map(({ id, day }, index) => (
        <li key={id}>
          <button type="button" className="site-strip__photo" onClick={() => onOpen(id)}>
            <img src={thumbUrl(sharePhotoUrl(token, id))} alt={`${day} 施工照片`} loading="lazy" />
            {photos[index - 1]?.day !== day && <span>{formatDay(day)}</span>}
          </button>
        </li>
      ))}
    </ul>
  )
}

function LogList({ token, logs, shownAbove, onOpen }: Photos & { logs: SiteLog[]; shownAbove?: ReadonlySet<number> }) {
  return (
    <ul className="group">
      {logs.map((log) => {
        const photoIds = log.photoIds.filter((id) => !shownAbove?.has(id))
        return (
          <li key={log.id} className="group__item">
            <strong>{formatPlanDay(log.logDate)}</strong>
            {log.stopReason && <span className="badge client-log__stop">停工：{stopReasonLabel(log.stopReason)}</span>}
            {!isAutoStopSummary(log) && <p className="pre-wrap">{log.summary}</p>}
            {photoIds.length > 0 && (
              <div className="photo-grid">
                {photoIds.map((id) => (
                  <button key={id} type="button" className="lightbox__thumb" onClick={() => onOpen(id)}>
                    <img src={thumbUrl(sharePhotoUrl(token, id))} alt={`${log.logDate} 施工照片`} loading="lazy" />
                  </button>
                ))}
              </div>
            )}
          </li>
        )
      })}
    </ul>
  )
}

function ProgressSiteLogs({ token, logs, shownAbove, onOpen }: Photos & { logs: SiteLog[]; shownAbove?: ReadonlySet<number> }) {
  const [latest, ...older] = logs
  const recent = latestSitePhotos(logs, shownAbove)
  return (
    <section className="stack" aria-labelledby="site-logs-title">
      <h2 id="site-logs-title">施工日誌</h2>
      {recent.length > 0 && <PhotoStrip token={token} photos={recent} onOpen={onOpen} />}
      {latest ? <LogList token={token} logs={[latest]} shownAbove={new Set(recent.map(({ id }) => id))} onOpen={onOpen} /> : <p className="empty">尚無日誌。</p>}
      {older.length > 0 && (
        <details className="client-fold__list">
          <summary>更早的日誌 {older.length} 篇</summary>
          <LogList token={token} logs={older} onOpen={onOpen} />
        </details>
      )}
    </section>
  )
}

export default ProgressSiteLogs
