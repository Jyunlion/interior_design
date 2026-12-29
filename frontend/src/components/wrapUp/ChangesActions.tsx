import { useState } from 'react'
import { casePageApi } from '../../api/casePage.ts'
import type { WrapUpUnseenChange } from '../../api/types.ts'
import { crewNewsMessage, datesUnseen } from '../../lib/crewChanges.ts'
import { forgetReminded, rememberReminded } from '../../lib/dayReminders.ts'
import { shareUrl } from '../../lib/share.ts'
import { changesKey } from '../../lib/wrapUp.ts'
import LineShareLink from '../LineShareLink.tsx'
import type { RowTools } from './WrapUpRow.tsx'

function ChangesActions({ change, today, tools: { busy, act, settle } }: { change: WrapUpUnseenChange; today: string; tools: RowTools }) {
  const [message, setMessage] = useState('')
  const who = change.crewName || `${change.trade}師傅`

  async function prepare() {
    const [visits, { crews }, { token }] = await Promise.all([casePageApi.listCaseSchedule(change.caseId), casePageApi.listDrawingViews(change.caseId), casePageApi.crewAssignmentLink(change.assignmentId)])
    const assignment = visits.find(({ id }) => id === change.assignmentId)
    if (!assignment) {
      return { text: `${who}明天不進場了` }
    }
    const drawingUpdates = crews.filter(({ assignmentId, state }) => assignmentId === change.assignmentId && state !== 'seen')
    if (!assignment.contentChange && drawingUpdates.length === 0) {
      return { text: `${who}已經看過修改了` }
    }
    setMessage(crewNewsMessage({ assignment: { ...assignment, drawingUpdates }, before: datesUnseen(assignment) ? assignment.dateChange : undefined }, shareUrl(token)))
  }

  function told() {
    rememberReminded(today, changesKey(change))
    settle({ text: `傳給${who}了，等對方看`, undo: async () => forgetReminded(today, changesKey(change)) })
  }

  return (
    <div className="wrap-row__actions">
      {message ? (
        <LineShareLink className="button button--line" label={`LINE 傳給${who}`} message={message} onShared={told}>
          {`LINE 傳給${who}`}
        </LineShareLink>
      ) : (
        <button type="button" className="button button--primary" aria-label={`準備訊息給${who}`} disabled={busy} onClick={() => act(prepare)}>
          準備訊息
        </button>
      )}
    </div>
  )
}

export default ChangesActions
