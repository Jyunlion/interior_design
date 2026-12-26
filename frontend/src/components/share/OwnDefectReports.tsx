import { useState } from 'react'
import { shareDefectsApi } from '../../api/shareDefects.ts'
import type { ShareDefectReport, ShareView } from '../../api/types.ts'
import { waitsForAnswer } from '../../lib/clientDefects.ts'
import ErrorText from '../ErrorText.tsx'
import DefectPhotos from './DefectPhotos.tsx'
import { errorMessage } from '../../api/request.ts'

type Props = { token: string; reports: ShareDefectReport[]; onUpdated: (view: ShareView) => void }

function OwnDefectReports({ token, reports, onUpdated }: Props) {
  if (reports.length === 0) {
    return null
  }
  const ordered = [...reports].sort((a, b) => Number(waitsForAnswer(b)) - Number(waitsForAnswer(a)) || b.id - a.id)
  return (
    <section className="stack" aria-labelledby="own-reports-title">
      <h2 id="own-reports-title">
        您圈的地方 <span className="muted">{reports.length} 處</span>
      </h2>
      <ul className="group">
        {ordered.map((report) => (
          <OwnReport key={report.id} token={token} report={report} onUpdated={onUpdated} />
        ))}
      </ul>
    </section>
  )
}

function OwnReport({ token, report, onUpdated }: Omit<Props, 'reports'> & { report: ShareDefectReport }) {
  const [asking, setAsking] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const waiting = waitsForAnswer(report)

  async function withdraw() {
    setBusy(true)
    try {
      onUpdated(await shareDefectsApi.withdraw(token, report.id))
    } catch (failure) {
      setError(errorMessage(failure))
      setBusy(false)
    }
  }

  return (
    <li className="group__item punch-item">
      <div className="row">
        <span className="group__title">{report.location || '要修的地方'}</span>
        <span className={`badge ${waiting ? 'badge--warning' : 'badge--replied'}`}>{waiting ? '等設計師回覆' : '設計師已回覆'}</span>
      </div>
      <p className="pre-wrap punch-item__text">{report.description}</p>
      {report.reply && (
        <p className="pre-wrap">
          <strong>設計師回覆：</strong>
          {report.reply}
        </p>
      )}
      <DefectPhotos token={token} item={report} />
      <ErrorText message={error} />
      {waiting && !asking && (
        <button type="button" className="button button--quiet button--small own-report__withdraw no-print" aria-label={`撤回：${report.description}`} onClick={() => setAsking(true)}>
          撤回
        </button>
      )}
      {asking && (
        <div className="button-row button-row--split no-print" role="group" aria-label="撤回這一處">
          <button type="button" className="button button--secondary button--small" onClick={() => setAsking(false)}>
            不撤回
          </button>
          <button type="button" className="button button--danger button--small" disabled={busy} onClick={() => void withdraw()}>
            確定撤回
          </button>
        </div>
      )}
    </li>
  )
}

export default OwnDefectReports
