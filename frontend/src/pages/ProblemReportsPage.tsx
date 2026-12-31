import { useState } from 'react'
import { Link } from 'react-router'
import { problemPhotoUrl, problemReportsApi } from '../api/problemReports.ts'
import { errorMessage } from '../api/request.ts'
import type { ProblemReport } from '../api/types.ts'
import DeleteConfirm from '../components/DeleteConfirm.tsx'
import EmptySketch from '../components/EmptySketch.tsx'
import ErrorText from '../components/ErrorText.tsx'
import LineShareLink from '../components/LineShareLink.tsx'
import PageHeader from '../components/PageHeader.tsx'
import { formatShortDateTime } from '../lib/format.ts'
import { deviceName, reportMessage } from '../lib/problemReport.ts'
import { useLoaded } from '../lib/useLoaded.ts'
import '../styles/problem-reports.css'

type CardProps = { report: ProblemReport; onChanged: (report: ProblemReport) => void; onRemoved: () => void }

function ReportCard({ report, onChanged, onRemoved }: CardProps) {
  const [removing, setRemoving] = useState(false)
  const [error, setError] = useState('')
  const { id, title, page, note, hasPhoto, createdAt, device, screen, resolvedAt } = report
  const name = `回報 #${id}`

  async function setResolved(resolved: boolean) {
    try {
      onChanged(await problemReportsApi.setResolved(id, resolved))
      setError('')
    } catch (failure) {
      setError(errorMessage(failure))
    }
  }

  return (
    <article className="card stack" aria-label={name}>
      <p className="problem-report__head">
        <Link to={page}>{title || page}</Link>
        <span className="muted">#{id}</span>
      </p>
      {note && <p className="problem-report__note">{note}</p>}
      {hasPhoto && (
        <a href={problemPhotoUrl(id)} target="_blank" rel="noreferrer">
          <img className="problem-report__photo" src={problemPhotoUrl(id)} alt={`${name}附的圖`} loading="lazy" />
        </a>
      )}
      <p className="muted problem-report__facts">
        {formatShortDateTime(createdAt)}・{deviceName(device)} {screen}・{page}
      </p>
      <div className="button-row">
        <button type="button" className="button button--secondary button--small" aria-label={`${resolvedAt ? '重新打開' : '處理好了'}：${name}`} onClick={() => void setResolved(!resolvedAt)}>
          {resolvedAt ? '重新打開' : '處理好了'}
        </button>
        {!resolvedAt && (
          <LineShareLink className="button button--quiet button--small" label={`用 LINE 傳${name}`} message={reportMessage(report)}>
            LINE
          </LineShareLink>
        )}
        <button type="button" className="button button--quiet button--small" aria-label={`刪除${name}`} onClick={() => setRemoving(true)}>
          刪除
        </button>
      </div>
      <ErrorText message={error} />
      {removing && (
        <DeleteConfirm
          label={name}
          onDelete={async () => {
            await problemReportsApi.remove(id)
            onRemoved()
          }}
          onCancel={() => setRemoving(false)}
        />
      )}
    </article>
  )
}

function ProblemReportsPage() {
  const reports = useLoaded('problem-reports', problemReportsApi.list)
  const all = reports.value ?? []
  const open = all.filter(({ resolvedAt }) => !resolvedAt)
  const resolved = all.filter(({ resolvedAt }) => resolvedAt)

  const cards = (shown: ProblemReport[]) =>
    shown.map((report) => (
      <ReportCard
        key={report.id}
        report={report}
        onChanged={(changed) => reports.change((latest) => latest.map((other) => (other.id === changed.id ? changed : other)))}
        onRemoved={() => reports.change((latest) => latest.filter(({ id }) => id !== report.id))}
      />
    ))

  return (
    <main className="page">
      <PageHeader title="回報的問題" backTo="/studio" />
      <ErrorText message={reports.error} />
      {reports.phase === 'loading' && <p className="muted">載入中…</p>}
      {reports.value && open.length === 0 && <EmptySketch title="沒有還沒處理的回報" rows={[{ name: '報價單', detail: '想改單價，找不到在哪裡改', end: '右上角「？」' }]} />}
      {cards(open)}
      {resolved.length > 0 && (
        <details className="problem-report__resolved">
          <summary>處理好的（{resolved.length}）</summary>
          <div className="stack">{cards(resolved)}</div>
        </details>
      )}
    </main>
  )
}

export default ProblemReportsPage
