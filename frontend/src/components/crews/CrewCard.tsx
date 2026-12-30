import type { CrewBookVisit, CrewContact } from '../../api/types.ts'
import { telHref } from '../../lib/contactLinks.ts'
import { crewScheduleMessage } from '../../lib/crews.ts'
import { shareUrl } from '../../lib/share.ts'
import type { CrewLink } from '../../lib/useCrewLink.ts'
import CopyLineId from '../CopyLineId.tsx'
import LineShareLink from '../LineShareLink.tsx'
import { useRowMenu } from '../useRowMenu.tsx'
import { WeeksScale, WeeksTape } from './WeeksTape.tsx'
import TradeIcon from '../TradeIcon.tsx'

type Props = {
  contact: CrewContact
  visits: CrewBookVisit[]
  today: string
  scheduleToken: string
  schedule: CrewLink
  scheduleOpen: boolean
  onSchedule: () => void
  onEdit: () => void
  deleteWarning: string
  onDelete: () => Promise<void>
}

function CrewCard({ contact, visits, today, scheduleToken, schedule, scheduleOpen, onSchedule, onEdit, deleteWarning, onDelete }: Props) {
  const { menu, confirm } = useRowMenu({
    subject: contact.name,
    bare: true,
    remove: { label: contact.name, consequence: deleteWarning, linkSent: false, onDelete },
  })

  return (
    <section className="crew-namecard" aria-label="聯絡資料">
      <div className="crew-namecard__head">
        <h2>{contact.name}</h2>
        <div className="crew-namecard__actions">
          <button type="button" className="button button--secondary button--small" aria-label={`編輯${contact.name}`} onClick={onEdit}>
            編輯
          </button>
          {menu}
        </div>
      </div>
      {contact.trades.length > 0 && (
        <p className="crew-namecard__trades">
          {contact.trades.map((trade) => (
            <span key={trade} className="trade-name">
              <TradeIcon trade={trade} />
              {trade}
            </span>
          ))}
        </p>
      )}
      {contact.aliases.length > 0 && <p className="muted">別名：{contact.aliases.join('、')}</p>}
      {contact.note && <p className="crew-namecard__note">{contact.note}</p>}
      {confirm}
      <div className="crew-namecard__reach">
        {!contact.phone && (
          <button type="button" className="button button--secondary" onClick={onEdit}>
            ＋ 加電話
          </button>
        )}
        {contact.phone && (
          <a className="button button--primary" href={telHref(contact.phone)} data-call={`contact:${contact.id}`}>
            撥打 {contact.phone}
          </a>
        )}
        {!scheduleOpen &&
          (scheduleToken ? (
            <LineShareLink className="button button--secondary" message={crewScheduleMessage(contact.name, shareUrl(scheduleToken))}>
              LINE 傳行程
            </LineShareLink>
          ) : (
            <button type="button" className="button button--secondary" disabled={schedule.busy} onClick={onSchedule}>
              傳行程
            </button>
          ))}
      </div>
      {contact.lineId && (
        <p className="crew-namecard__line">
          <span>LINE ID：{contact.lineId}</span>
          <CopyLineId lineId={contact.lineId} name={contact.name} />
        </p>
      )}
      <div className="crew-namecard__weeks">
        <WeeksScale today={today} />
        <WeeksTape visits={visits} today={today} />
      </div>
    </section>
  )
}

export default CrewCard
