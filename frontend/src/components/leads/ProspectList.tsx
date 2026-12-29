import { useState } from 'react'
import { Link } from 'react-router'
import type { Lead } from '../../api/types.ts'
import { intakeStatus } from '../../lib/clientIntakes.ts'
import { formatShortDateTime } from '../../lib/format.ts'
import { type Prospect, type ProspectGroups, prospectPath, prospectWish } from '../../lib/prospects.ts'
import LeadRow from './LeadRow.tsx'
import { useProspectActions } from './useProspectActions.tsx'

type Listed = { opened?: Prospect; beside: boolean; onChanged: () => void }

function LeadGroup({ title, prospects, opened, leading, ...listed }: Listed & { title: string; prospects: Prospect[]; leading?: Prospect }) {
  return (
    prospects.length > 0 && (
      <section className="stack" aria-label={title}>
        <h2 className="section-title prospects__title">
          {title} <span className="muted">{prospects.length} 位</span>
        </h2>
        <ul className="group">
          {prospects.map((prospect) => (
            <LeadRow key={prospect.key} prospect={prospect as Prospect & { lead: Lead }} opened={prospect.key === opened?.key} leads={prospect === leading} {...listed} />
          ))}
        </ul>
      </section>
    )
  )
}

function parkedText({ paused, intake }: Prospect): string {
  if (paused) {
    return [`${formatShortDateTime(paused.pausedAt)} ${paused.kind === 'case' ? '封存' : '暫停'}`, paused.reason].filter(Boolean).join('・')
  }
  return intake ? intakeStatus(intake).text : ''
}

function ParkedRow({ prospect, opened, beside, onChanged }: Omit<Listed, 'opened'> & { prospect: Prospect; opened: boolean }) {
  const { main, message } = useProspectActions({ prospect, compact: true, onChanged })
  const wish = prospectWish(prospect)
  return (
    <li className={`prospect${opened ? ' prospect--opened' : ''}`}>
      <Link className="prospect__name" to={prospectPath(prospect)} replace={beside} aria-current={opened || undefined}>
        {prospect.name}
      </Link>
      {wish && <p className="prospect__wish">{wish}</p>}
      <div className="prospect__foot">
        <span className="prospect__stage muted">{parkedText(prospect)}</span>
        {!opened && prospect.paused && main}
      </div>
      {message}
    </li>
  )
}

function ParkedGroup({ title, label, prospects, opened, ...listed }: Listed & { title: string; label: string; prospects: Prospect[] }) {
  const holdsOpened = prospects.some(({ key }) => key === opened?.key)
  const [unfolded, setUnfolded] = useState(false)
  return (
    prospects.length > 0 && (
      <details open={unfolded || (listed.beside && holdsOpened)} onToggle={(event) => setUnfolded(event.currentTarget.open)}>
        <summary>{title}</summary>
        <ul className="group" aria-label={label}>
          {prospects.map((prospect) => (
            <ParkedRow key={prospect.key} prospect={prospect} opened={prospect.key === opened?.key} {...listed} />
          ))}
        </ul>
      </details>
    )
  )
}

function ProspectList({ groups: { yours, theirs, paused, closed }, ...listed }: Listed & { groups: ProspectGroups }) {
  const leading = listed.beside ? undefined : (yours[0] ?? theirs[0])
  return (
    <>
      <LeadGroup title="換你處理" prospects={yours} leading={leading} {...listed} />
      <LeadGroup title="等對方" prospects={theirs} leading={leading} {...listed} />
      <ParkedGroup title={`暫不進行 ${paused.length} 位`} label="暫不進行的客人" prospects={paused} {...listed} />
      <ParkedGroup title={`已建案與停用的需求調查 ${closed.length} 份`} label="已建案與停用的需求調查" prospects={closed} {...listed} />
    </>
  )
}

export default ProspectList
