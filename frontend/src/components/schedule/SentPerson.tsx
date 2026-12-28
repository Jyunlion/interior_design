import { useId, useState } from 'react'
import type { CrewWeek, CrewWeekPerson } from '../../api/types.ts'
import { telHref } from '../../lib/contactLinks.ts'
import { crewWeekMessage, personStatus } from '../../lib/crewWeekSend.ts'
import LineShareLink from '../LineShareLink.tsx'
import WeekVisits from './WeekVisits.tsx'

type Props = { person: CrewWeekPerson; week: CrewWeek; today: string; busy: boolean; onSent: () => void; onTakeBack: () => void }

function SentPerson({ person, week, today, busy, onSent, onTakeBack }: Props) {
  const [open, setOpen] = useState(false)
  const details = useId()
  return (
    <li className="week-sent">
      <div className="week-sent__row">
        <button type="button" className="week-sent__toggle" aria-expanded={open} aria-controls={details} onClick={() => setOpen(!open)}>
          <span className="week-sent__name">{person.name}</span>
          <span className={person.state === 'sent' ? 'reminder-done' : 'muted'}>{person.state === 'sent' ? `✓ ${personStatus(person)}` : personStatus(person)}</span>
        </button>
        {person.state === 'sent' && (
          <button type="button" className="button button--quiet button--small" disabled={busy} aria-label={`復原，其實沒傳給${person.name}`} onClick={onTakeBack}>
            復原
          </button>
        )}
      </div>
      {open && (
        <div id={details} className="week-sent__details">
          <WeekVisits visits={person.visits} />
          <div className="button-row">
            <LineShareLink className="button button--secondary button--small" message={crewWeekMessage(person, week, today)} label={`再傳 LINE 給${person.name}`} onShared={onSent}>
              再傳 LINE
            </LineShareLink>
            {person.phone && (
              <a className="button button--secondary button--small" href={telHref(person.phone)} data-call={person.contactId ? `contact:${person.contactId}` : person.visits.length > 0 ? `visit:${person.visits[0].id}` : undefined} aria-label={`撥打給${person.name}`}>
                撥打
              </a>
            )}
          </div>
        </div>
      )}
    </li>
  )
}

export default SentPerson
