import { useState } from 'react'
import { Link } from 'react-router'
import { casePageApi } from '../../api/casePage.ts'
import type { AppointmentReminder } from '../../api/types.ts'
import { telHref } from '../../lib/contactLinks.ts'
import { appointmentReminderKey, appointmentReminderMessage, forgetReminded, rememberReminded } from '../../lib/dayReminders.ts'
import { visitPath } from '../../lib/todayAgenda.ts'
import LineShareLink from '../LineShareLink.tsx'
import type { RowTools } from './WrapUpRow.tsx'

function AppointmentActions({ appointment, today, tools: { busy, act, settle } }: { appointment: AppointmentReminder; today: string; tools: RowTools }) {
  const [token, setToken] = useState(appointment.progressToken)
  const { intakeId, caseId, caseName, clientName, clientPhone, reply } = appointment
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

  function reminded() {
    rememberReminded(today, key)
    settle({ text: `提醒過${who}明天的約`, undo: async () => forgetReminded(today, key) })
  }

  return (
    <div className="wrap-row__actions">
      {token || intakeId ? (
        <LineShareLink className="button button--line" label={`LINE 提醒${who}`} message={appointmentReminderMessage(appointment, token)} onShared={reminded}>
          LINE 提醒
        </LineShareLink>
      ) : (
        <button type="button" className="button button--line" aria-label={`產生連結再提醒${who}`} disabled={busy} onClick={() => act(async () => setToken((await casePageApi.progressLink(caseId)).token))}>
          產生連結
        </button>
      )}
      {clientPhone && (
        <a className="button button--secondary" href={telHref(clientPhone)} aria-label={`撥打給${who}`}>
          撥打
        </a>
      )}
    </div>
  )
}

export default AppointmentActions
