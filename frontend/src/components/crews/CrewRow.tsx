import { Link } from 'react-router'
import { telHref } from '../../lib/contactLinks.ts'
import { crewWhereabouts, type CrewListing } from '../../lib/crewBook.ts'
import { pastDay } from '../../lib/crews.ts'
import CopyLineId from '../CopyLineId.tsx'
import Money from '../Money.tsx'
import { WeeksTape } from './WeeksTape.tsx'

type Props = { crew: CrewListing; booked: boolean; opened: boolean; today: string }

function CrewRow({ crew: { contact, visits, unpaid, lastCase }, booked, opened, today }: Props) {
  const lastWorked = contact.lastWorkedOn ? `最近 ${pastDay(contact.lastWorkedOn, today)}` : ''
  const neverBooked = contact.lastWorkedOn === '' && visits.length === 0
  return (
    <li className={opened ? 'crew-entry reveal-row crew-entry--opened' : 'crew-entry reveal-row'}>
      <div className="crew-entry__text">
        <Link className="crew-entry__name" to={`/crews/${contact.id}`} aria-current={opened || undefined}>
          {contact.name}
        </Link>
        <span className="crew-entry__trades">{contact.trades.join('・')}</span>
        {unpaid > 0 && (
          <span className="crew-entry__unpaid">
            未付 <Money amount={unpaid} />
          </span>
        )}
        <span className="crew-entry__where">{neverBooked ? '還沒排過工' : booked ? crewWhereabouts(visits, today, lastCase) : lastWorked}</span>
      </div>
      {contact.phone ? (
        <a className="button button--secondary button--small reveal" href={telHref(contact.phone)} data-call={`contact:${contact.id}`} aria-label={`撥打給${contact.name}`}>
          撥打
        </a>
      ) : (
        contact.lineId && <CopyLineId className="reveal" lineId={contact.lineId} name={contact.name} />
      )}
      {booked && <WeeksTape visits={visits} today={today} />}
    </li>
  )
}

export default CrewRow
