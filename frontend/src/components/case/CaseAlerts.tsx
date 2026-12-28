import { useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { alertOverdue, alertTiming, splitCaseAlerts, type CaseAlert, type CaseSection } from '../../lib/caseAlerts.ts'
import { todayInTaipei } from '../../lib/format.ts'
import type { TaskGroup } from '../../lib/taskOrder.ts'
import { isStandstill } from '../../lib/taskRank.ts'
import Money from '../Money.tsx'
import '../../styles/case-alerts.css'

type Props = {
  alerts: CaseAlert[]
  urgent: readonly TaskGroup[]
  startUnfolded?: boolean
  openSection: CaseSection | null
  onOpenSection: (section: CaseSection) => void
  onCloseSection: () => void
  onShowTab: (tab: string) => void
}

type RowProps = Omit<Props, 'alerts' | 'urgent' | 'startUnfolded'> & { alert: CaseAlert; today: string; brief: boolean }

function AlertRow({ alert, today, brief, openSection, onOpenSection, onCloseSection, onShowTab }: RowProps) {
  const { opens } = alert
  const overdue = alertOverdue(alert, today)
  const timing = alertTiming(alert, today)
  const urgent = overdue || isStandstill(alert.like)
  const body: ReactNode = (
    <>
      <span className="case-alert__main">
        <span className={`case-alert__title${urgent ? ' text-danger' : ''}`}>{alert.title}</span>
        {alert.amount ? (
          <>
            {' '}
            <Money amount={alert.amount} />
          </>
        ) : null}
        {alert.note && <span className={`case-alert__note muted${brief ? ' case-alert__note--brief' : ''}`}>{alert.note}</span>}
      </span>
      {timing && <span className={`case-alert__timing ${urgent ? 'text-danger' : alert.dueOn === today ? 'text-warning' : 'muted'}`}>{timing}</span>}
      <span className="chevron" aria-hidden="true">
        ›
      </span>
    </>
  )
  if ('to' in opens) {
    return (
      <Link className="case-alert" to={opens.to}>
        {body}
      </Link>
    )
  }
  if ('tab' in opens) {
    return (
      <button type="button" className="case-alert" onClick={() => onShowTab(opens.tab)}>
        {body}
      </button>
    )
  }
  const opened = openSection === opens.section
  return (
    <button type="button" className="case-alert" aria-expanded={opened} onClick={() => (opened ? onCloseSection() : onOpenSection(opens.section))}>
      {body}
    </button>
  )
}

function CaseAlerts({ alerts, urgent, startUnfolded = false, ...actions }: Props) {
  const [unfolded, setUnfolded] = useState(startUnfolded)
  const today = todayInTaipei()
  if (alerts.length === 0) {
    return null
  }
  const { all, shown, folded, foldedUrgent } = splitCaseAlerts(alerts, urgent, today)
  const rows = unfolded ? all : shown
  return (
    <section className="case-alerts" aria-label="這個案件要處理的事">
      <ul className="group">
        {rows.map((alert) => (
          <li key={alert.key}>
            <AlertRow alert={alert} today={today} brief={folded.length > 0 && !unfolded} {...actions} />
          </li>
        ))}
        {folded.length > 0 && (
          <li>
            <button type="button" className="case-alerts__more" aria-expanded={unfolded} onClick={() => setUnfolded(!unfolded)}>
              {unfolded ? '收起' : `還有 ${folded.length} 件${foldedUrgent > 0 ? `，${foldedUrgent} 件要先處理` : ''}`}
              <span aria-hidden="true">{unfolded ? ' ▴' : ' ▾'}</span>
            </button>
          </li>
        )}
      </ul>
    </section>
  )
}

export default CaseAlerts
