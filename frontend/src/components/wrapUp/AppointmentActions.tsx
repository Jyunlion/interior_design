import { Link } from 'react-router'
import type { AppointmentReminder } from '../../api/types.ts'
import { visitsApi } from '../../api/visits.ts'
import { telHref } from '../../lib/contactLinks.ts'
import { appointmentReminderKey, appointmentReminderMessage, forgetReminded, rememberReminded } from '../../lib/dayReminders.ts'
import { visitPath } from '../../lib/todayAgenda.ts'
import LineShareLink from '../LineShareLink.tsx'
import type { RowTools } from './WrapUpRow.tsx'

function AppointmentActions({ appointment, today, tools: { settle } }: { appointment: AppointmentReminder; today: string; tools: RowTools }) {
  const { id, intakeId, caseName, clientName, clientPhone, reply } = appointment
  const who = clientName || caseName || (intakeId ? '新客' : '業主')
  const key = appointmentReminderKey(appointment)

  if (reply) {
    return (
      <div className="wrap-row__actions">
        <Link className="button button--primary" to={visitPath(appointment)}>
          回覆改時間
        </Link>
      </div>
    )
  }

  async function undo() {
    forgetReminded(today, key)
    if (!intakeId && !appointment.sentAt) {
      await visitsApi.takeBackAppointmentSent(id)
    }
  }

  function reminded() {
    rememberReminded(today, key)
    if (!intakeId) {
      void visitsApi.recordAppointmentSent(id).catch(() => undefined)
    }
    settle({ text: `提醒過${who}明天的約`, undo })
  }

  return (
    <div className="wrap-row__actions">
      <LineShareLink className="button button--line" label={`LINE 提醒${who}`} message={appointmentReminderMessage(appointment, appointment.progressToken)} onShared={reminded}>
        LINE 提醒
      </LineShareLink>
      {clientPhone && (
        <a className="button button--secondary" href={telHref(clientPhone)} aria-label={`撥打給${who}`}>
          撥打
        </a>
      )}
    </div>
  )
}

export default AppointmentActions
