import { Link } from 'react-router'
import { telHref } from '../../lib/contactLinks.ts'
import { bookedSoon, crewWhereabouts, type CrewListing } from '../../lib/crewBook.ts'
import { pastDay } from '../../lib/crews.ts'
import CopyLineId from '../CopyLineId.tsx'
import Money from '../Money.tsx'
import { WeeksTape } from './WeeksTape.tsx'
import TradeIcon from '../TradeIcon.tsx'

type Props = { crew: CrewListing; booked: boolean; opened: boolean; today: string }

export function Unpaid({ amount }: { amount: number }) {
  return amount > 0 ? (
    <span className="crew-entry__unpaid">
      未付 <Money amount={amount} />
    </span>
  ) : null
}

function CrewRow({ crew: { contact, visits, unpaid, lastCase }, booked, opened, today }: Props) {
  const lastWorked = contact.lastWorkedOn ? `最近 ${pastDay(contact.lastWorkedOn, today)}` : ''
  const neverBooked = contact.lastWorkedOn === '' && visits.length === 0
  const onTape = booked && bookedSoon({ visits }, today)
  return (
    <li className={`crew-entry reveal-row${opened ? ' crew-entry--opened' : ''}${onTape ? '' : ' crew-entry--idle'}`}>
      <div className="crew-entry__text">
        <Link className="crew-entry__name" to={`/crews/${contact.id}`} aria-current={opened || undefined}>
          {contact.name}
        </Link>
        {contact.trades.length > 0 && (
          <span className="crew-entry__trades">
            {contact.trades.map((trade) => (
              <span key={trade} className="trade-name">
                <TradeIcon trade={trade} size="small" />
                {trade}
              </span>
            ))}
          </span>
        )}
        <Unpaid amount={unpaid} />
        <span className="crew-entry__where">{neverBooked ? '還沒排過工' : booked ? crewWhereabouts(visits, today, lastCase) : lastWorked}</span>
      </div>
      {contact.phone ? (
        <a className="button button--secondary button--small reveal" href={telHref(contact.phone)} data-call={`contact:${contact.id}`} aria-label={`撥打給${contact.name}`}>
          撥打
        </a>
      ) : (
        contact.lineId && <CopyLineId className="reveal" lineId={contact.lineId} name={contact.name} />
      )}
      {onTape && <WeeksTape visits={visits} today={today} />}
    </li>
  )
}

export default CrewRow
