import { useState } from 'react'
import { Link } from 'react-router'
import { errorMessage, leadApi } from '../../api/client.ts'
import type { ClientIntake, PausedLead } from '../../api/types.ts'
import { formatShortDateTime } from '../../lib/format.ts'
import { leadTitle } from '../../lib/leads.ts'
import { sentText } from '../../lib/portfolio.ts'
import ErrorText from '../ErrorText.tsx'
import { IntakeAnswers } from './IntakeDetails.tsx'

type Props = { paused: PausedLead[]; intakes: ClientIntake[]; onChanged: () => void }

function PausedLeadRow({ lead, intake, onChanged }: { lead: PausedLead; intake?: ClientIntake; onChanged: () => void }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const title = leadTitle(lead)

  async function resume() {
    setBusy(true)
    try {
      await leadApi.resume(lead.kind, lead.id)
      onChanged()
    } catch (failure) {
      setError(errorMessage(failure))
      setBusy(false)
    }
  }

  return (
    <li className="group__item">
      <div className="lead-row__head">
        <span className="group__main">
          {lead.kind === 'case' ? (
            <Link className="group__title" to={`/cases/${lead.id}`}>
              {title}
            </Link>
          ) : (
            <span className="group__title">{title}</span>
          )}
          {intake?.portfolio && <span className="muted">{sentText(intake.portfolio)}</span>}
          <span className="muted">{[`${formatShortDateTime(lead.pausedAt)} ${lead.kind === 'case' ? '封存' : '暫停'}`, lead.reason].filter(Boolean).join('・')}</span>
        </span>
        <button type="button" className="button button--secondary button--small" aria-label={`恢復洽談：${title}`} disabled={busy} onClick={() => void resume()}>
          恢復洽談
        </button>
      </div>
      <ErrorText message={error} />
      {intake?.submittedAt && (
        <details>
          <summary>看填寫的需求</summary>
          <IntakeAnswers intake={intake} />
        </details>
      )}
    </li>
  )
}

function PausedLeads({ paused, intakes, onChanged }: Props) {
  if (paused.length === 0) {
    return null
  }
  return (
    <details>
      <summary>暫不進行 {paused.length} 位</summary>
      <ul className="group" aria-label="暫不進行的客人">
        {paused.map((lead) => (
          <PausedLeadRow
            key={`${lead.kind}-${lead.id}`}
            lead={lead}
            intake={lead.kind === 'intake' ? intakes.find((intake) => intake.id === lead.id) : undefined}
            onChanged={onChanged}
          />
        ))}
      </ul>
    </details>
  )
}

export default PausedLeads
