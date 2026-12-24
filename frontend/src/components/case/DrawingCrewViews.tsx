import { useState } from 'react'
import { api, errorMessage } from '../../api/client.ts'
import type { Case, CaseCrewAssignment, CaseDocument, CaseDrawingViews, CrewDrawingStatus } from '../../api/types.ts'
import { crewNewsMessage } from '../../lib/crewChanges.ts'
import { crewDrawingStatusText, crewLabel, crewsNotSeen, drawingUpdateMessage, viewRecordText } from '../../lib/drawingUpdates.ts'
import { formatShortDateTime, todayInTaipei } from '../../lib/format.ts'
import { crewsMissingPins, missingPinsStatus, missingPinsText } from '../../lib/pinChanges.ts'
import { shareUrl } from '../../lib/share.ts'
import ErrorText from '../ErrorText.tsx'
import ShareActions from '../ShareActions.tsx'
import '../../styles/drawing-updates.css'

type UnseenProps = { assignmentId: number; name: string; status: string; title: string; message: (token: string) => string }

function UnseenCrew({ assignmentId, name, status, title, message }: UnseenProps) {
  const [token, setToken] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function prepare() {
    setBusy(true)
    try {
      setToken((await api.crewAssignmentLink(assignmentId)).token)
      setError('')
    } catch (failure) {
      setError(errorMessage(failure))
    } finally {
      setBusy(false)
    }
  }

  return (
    <li className="drawing-crews__crew">
      <div className="drawing-crews__line">
        <span className="drawing-crews__text">
          <strong>{name}</strong>
          <span className="muted">{status}</span>
        </span>
        {!token && (
          <button type="button" className="button button--secondary button--small" disabled={busy} aria-label={`LINE 傳給師傅：${name}`} onClick={() => void prepare()}>
            LINE 傳給師傅
          </button>
        )}
      </div>
      <ErrorText message={error} />
      {token && <ShareActions reveal token={token} title={title} message={message(token)} previewLabel="預覽師傅畫面" />}
    </li>
  )
}

function unseenVersionOf(caseData: Case, crew: CrewDrawingStatus, missing?: CaseCrewAssignment): UnseenProps {
  const name = crewLabel(crew)
  return {
    assignmentId: crew.assignmentId,
    name,
    status: [crewDrawingStatusText(crew, todayInTaipei()), ...(missing ? [missingPinsText(missing, crew.groupId)] : [])].join('・'),
    title: `告訴${name}圖面更新了`,
    message: (token) => (missing ? newsMessage(missing, token) : drawingUpdateMessage(caseData, crew)),
  }
}

function unseenPinsOf(crew: CaseCrewAssignment, groupId: number): UnseenProps {
  const name = crewLabel(crew)
  return { assignmentId: crew.id, name, status: missingPinsStatus(crew, groupId, todayInTaipei()), title: `告訴${name}圖上改了哪裡`, message: (token) => newsMessage(crew, token) }
}

const newsMessage = (assignment: CaseCrewAssignment, token: string) => crewNewsMessage({ assignment, before: assignment.dateChange ?? undefined }, shareUrl(token))

type Props = { caseData: Case; latest: CaseDocument; crewViews: CaseDrawingViews; crews?: CaseCrewAssignment[] }

function DrawingCrewViews({ caseData, latest, crewViews, crews = [] }: Props) {
  const affected = crewViews.crews.filter((crew) => crew.groupId === latest.groupId)
  const unseen = crewsNotSeen(affected, latest.groupId)
  const missingPins = crewsMissingPins(crews, latest.groupId)
  const onlyPins = missingPins.filter(({ id }) => !unseen.some(({ assignmentId }) => assignmentId === id))
  const records = crewViews.views.filter((view) => view.groupId === latest.groupId)
  if (affected.length === 0 && records.length === 0 && missingPins.length === 0) {
    return latest.needsCrewCheck ? <p className="muted">這次改版影響的工種，目前沒有還沒完工的師傅。</p> : null
  }
  const waiting = [
    ...unseen.map((crew) => unseenVersionOf(caseData, crew, missingPins.find(({ id }) => id === crew.assignmentId))),
    ...onlyPins.map((crew) => unseenPinsOf(crew, latest.groupId)),
  ]
  return (
    <section className="drawing-crews" aria-label={`${latest.title}師傅看過新版了嗎`}>
      {unseen.length > 0 && <p className="drawing-state drawing-state--todo">還有 {unseen.length} 組師傅沒看過新版</p>}
      {onlyPins.length > 0 && <p className="drawing-state drawing-state--todo">還有 {onlyPins.length} 組師傅沒看過圖上改的位置</p>}
      {affected.length > 0 && waiting.length === 0 && <p className="drawing-state drawing-state--done">師傅都看過第 {latest.version} 版</p>}
      {waiting.length > 0 && (
        <ul className="drawing-crews__list">
          {waiting.map((crew) => (
            <UnseenCrew key={crew.assignmentId} {...crew} />
          ))}
        </ul>
      )}
      {records.length > 0 && (
        <details>
          <summary>師傅看過的紀錄（{records.length}）</summary>
          <ul className="drawing-crews__list">
            {records.map((view) => (
              <li key={`${view.documentId}-${view.at}-${view.by}`} className="drawing-crews__record">
                <span>{viewRecordText(view)}</span>
                <span className="muted">
                  {formatShortDateTime(view.at)}・{view.by} 按的
                </span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  )
}

export default DrawingCrewViews
