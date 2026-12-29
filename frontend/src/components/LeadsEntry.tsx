import { Link } from 'react-router'
import type { Appointment, Lead } from '../api/types.ts'
import { leadNextText } from '../lib/leadActions.ts'
import { leadsPath, leadTitle, nextLeadMeeting } from '../lib/leads.ts'
import '../styles/home-fold.css'

function LeadsEntry({ leads, failed, today, nextShown }: { leads: Lead[] | null; failed: boolean; today: string; nextShown?: Appointment | null }) {
  const yours = leads?.filter(({ waitingFor }) => waitingFor === 'designer') ?? []
  const nobody = leads?.length === 0
  const meeting = nextLeadMeeting(leads ?? [], today, nextShown)
  return (
    <Link className="home-fold home-entry" to={leadsPath}>
      <span className="group__main">
        <span className="home-fold__title home-entry__title">
          {nobody ? '傳需求調查給新客' : '洽談中的客人'} {leads && !nobody && <span className="home-fold__meta">{leads.length} 位</span>}
        </span>
        {failed && <span className="home-fold__line">進度沒載入，點進去再試一次</span>}
        {yours.length > 0 && (
          <span className="home-fold__line">
            <strong className="home-entry__yours">{yours.length} 位換你處理</strong>・{leadTitle(yours[0])}：{leadNextText(yours[0])}
          </span>
        )}
        {leads && leads.length > 0 && yours.length === 0 && <span className="home-fold__line">都不用你處理</span>}
        {nobody && <span className="home-fold__line">請對方自己填預算、坪數和想法</span>}
        {meeting && <span className="home-fold__line">下次見面 {meeting}</span>}
      </span>
      <span className="chevron" aria-hidden="true">
        ›
      </span>
    </Link>
  )
}

export default LeadsEntry
