import { useRef, useState, type ReactNode } from 'react'
import { Link, useLocation } from 'react-router'
import type { Case, CaseCrewAssignment, CrewContact } from '../../api/types.ts'
import { assignmentInsuranceWarning } from '../../lib/crewInsurance.ts'
import { delayRiskAnchor } from '../../lib/delayRisk.ts'
import { formatDayRange, scheduleAnchor } from '../../lib/schedule.ts'
import type { ShiftNotice } from '../../lib/shiftNotices.ts'
import { siteReminderText, type SiteReminder } from '../../lib/siteReminders.ts'
import { useGuardedClose } from '../../lib/unsavedEdits.ts'
import CaseDelayRisks from '../case/CaseDelayRisks.tsx'
import { AddedAfterDone, NeverScheduled } from '../case/ConstructionScope.tsx'
import DirectoryHint from './DirectoryHint.tsx'
import ShiftPending from './ShiftPending.tsx'
import '../../styles/reminders.css'

type Run = (action: () => Promise<unknown>) => Promise<boolean>

type Props = {
  caseData: Case
  assignments: CaseCrewAssignment[] | null
  reminders: SiteReminder[]
  today: string
  run: Run
  onChanged?: () => void
  onOpenShift: (notice: ShiftNotice, opener: HTMLElement) => void
  onContactAdded: (contact: CrewContact) => void
  onNameDismissed: (name: string) => void
}

type RowProps = Omit<Props, 'reminders' | 'assignments' | 'onChanged'> & { reminder: SiteReminder }

function Lines({ title, children }: { title: string; children: ReactNode }) {
  return (
    <>
      <strong>{title}</strong>
      <ul className="reminders__rows">{children}</ul>
    </>
  )
}

function crewOf({ trade, crewName }: Pick<CaseCrewAssignment, 'trade' | 'crewName'>): string {
  return [trade, crewName].filter(Boolean).join('・')
}

function ReminderRow({ reminder, caseData, today, run, onOpenShift, onContactAdded, onNameDismissed }: RowProps) {
  switch (reminder.kind) {
    case 'delay':
      return null
    case 'shift':
      return <ShiftPending notices={reminder.notices} onOpen={onOpenShift} />
    case 'added':
      return <AddedAfterDone caseId={caseData.id} added={reminder.added} run={run} />
    case 'unscheduled':
      return <NeverScheduled caseData={caseData} added={caseData.summary?.addedAfterDone} run={run} />
    case 'silent':
      return (
        <Lines title={siteReminderText(reminder)}>
          {reminder.crews.map(({ visit, reason }) => (
            <li key={visit.id} className="row">
              <span>
                {crewOf(visit)} <span className="muted">{formatDayRange(visit.startsOn, visit.endsOn)}</span>
                <span className="reminders__why">{reason}</span>
              </span>
              <a className="button button--secondary button--small" href={`#${scheduleAnchor(visit.id)}`} aria-label={`去傳：${crewOf(visit)}`}>
                去傳
              </a>
            </li>
          ))}
        </Lines>
      )
    case 'insurance':
      return (
        <Lines title={siteReminderText(reminder)}>
          {reminder.visits.map((visit) => {
            const contactId = visit.insurance?.contactId
            return (
              <li key={visit.id} className="row">
                <span>
                  {crewOf(visit)}
                  <span className="reminders__why">{assignmentInsuranceWarning(visit, today)?.text}</span>
                </span>
                {contactId && (
                  <Link className="button button--secondary button--small" to={`/crews/${contactId}`} aria-label={`更新意外險：${crewOf(visit)}`}>
                    更新
                  </Link>
                )}
              </li>
            )
          })}
        </Lines>
      )
    case 'overlap':
      return (
        <Lines title={siteReminderText(reminder)}>
          {reminder.overlaps.map(({ key, text }) => (
            <li key={key}>{text}</li>
          ))}
        </Lines>
      )
    case 'directory':
      return (
        <ul className="directory-hints" aria-label="還沒在師傅通訊錄">
          {reminder.contacts.map((contact) => (
            <DirectoryHint key={contact.name} contact={contact} onAdded={onContactAdded} onDismissed={onNameDismissed} />
          ))}
        </ul>
      )
  }
}

function SiteReminders({ reminders, assignments, onChanged, ...shared }: Props) {
  const { hash, key } = useLocation()
  const list = useRef<HTMLUListElement>(null)
  const linked = hash === `#${delayRiskAnchor}`
  const visit = `${key}${hash}`
  const [choice, setChoice] = useState<{ visit: string; open: boolean } | null>(null)
  const open = linked && choice?.visit !== visit ? true : (choice?.open ?? false)
  const toggle = useGuardedClose(list, () => setChoice({ visit, open: !open }))
  if (reminders.length === 0 && !open) {
    return null
  }
  const others = reminders.filter(({ kind }) => kind !== 'delay')
  return (
    <section className="reminders" aria-label="工地要處理的事">
      <button type="button" className="reminders__line" aria-expanded={open} onClick={toggle}>
        <span className="reminders__texts">
          {reminders.map((reminder) => (
            <span key={reminder.kind}>{siteReminderText(reminder)}</span>
          ))}
          {reminders.length === 0 && <span>都處理好了</span>}
        </span>
        <span className="reminders__more">
          {open ? '收起' : `共 ${reminders.length} 件`}
          <span aria-hidden="true">{open ? ' ▴' : ' ▾'}</span>
        </span>
      </button>
      {open && (
        <ul ref={list} className="reminders__list">
          <li>
            <CaseDelayRisks caseData={shared.caseData} assignments={assignments} onChanged={onChanged} />
          </li>
          {others.map((reminder) => (
            <li key={reminder.kind}>
              <ReminderRow reminder={reminder} {...shared} />
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

export default SiteReminders
