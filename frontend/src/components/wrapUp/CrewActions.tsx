import { useState } from 'react'
import { Link } from 'react-router'
import { casePageApi } from '../../api/casePage.ts'
import { crewWeekApi } from '../../api/crewWeek.ts'
import { phoneAgreementsApi } from '../../api/phoneAgreements.ts'
import type { CrewReminder } from '../../api/types.ts'
import { schedulePath } from '../../lib/casePlaces.ts'
import { telHref } from '../../lib/contactLinks.ts'
import { crewReminderKey, crewReminderMessage, forgetReminded, rememberReminded } from '../../lib/dayReminders.ts'
import { waitsForPhoneConfirm } from '../../lib/phoneConfirm.ts'
import LineShareLink from '../LineShareLink.tsx'
import type { RowTools } from './WrapUpRow.tsx'

function CrewActions({ crew, today, tools: { busy, act, settle } }: { crew: CrewReminder; today: string; tools: RowTools }) {
  const [token, setToken] = useState(crew.shareToken)
  const who = crew.crewName || `${crew.trade}師傅`

  if (crew.reschedule) {
    return (
      <div className="wrap-row__actions">
        <Link className="button button--primary" to={schedulePath(crew.caseId, crew.id)}>
          回覆改期
        </Link>
      </div>
    )
  }

  function reminded() {
    const told = crewWeekApi.told([crew])
    told.catch(() => undefined)
    rememberReminded(today, crewReminderKey(crew))
    settle({
      text: `提醒過${who}，等對方回`,
      undo: async () => {
        const sent = await told.catch(() => null)
        if (sent) {
          await crewWeekApi.untold({ visitIds: [crew.id], sentAt: sent.sentAt })
        }
        forgetReminded(today, crewReminderKey(crew))
      },
    })
  }

  return (
    <div className="wrap-row__actions">
      {token ? (
        <LineShareLink className="button button--line" label={`LINE 提醒${who}`} message={crewReminderMessage(crew, token)} onShared={reminded}>
          LINE 提醒
        </LineShareLink>
      ) : (
        <button type="button" className="button button--primary" aria-label={`產生連結再提醒${who}`} disabled={busy} onClick={() => act(async () => setToken((await casePageApi.crewAssignmentLink(crew.id)).token))}>
          產生連結
        </button>
      )}
      {waitsForPhoneConfirm(crew, today) && (
        <button
          type="button"
          className="button button--secondary"
          aria-label={`${who}電話確認了`}
          disabled={busy}
          onClick={() =>
            act(async () => {
              await phoneAgreementsApi.confirm(crew.id, true)
              return { text: `${who}電話確認明天進場`, undo: () => phoneAgreementsApi.confirm(crew.id, false) }
            })
          }
        >
          電話確認了
        </button>
      )}
      {crew.crewPhone && (
        <a className="button button--secondary" href={telHref(crew.crewPhone)} data-call={`visit:${crew.id}`} aria-label={`撥打給${who}`}>
          撥打
        </a>
      )}
    </div>
  )
}

export default CrewActions
