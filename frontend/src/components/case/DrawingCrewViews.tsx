import { useState } from 'react'
import { api, errorMessage } from '../../api/client.ts'
import type { Case, CaseDocument, CaseDrawingViews, CrewDrawingStatus } from '../../api/types.ts'
import { crewDrawingStatusText, crewLabel, crewsNotSeen, drawingUpdateMessage, viewRecordText } from '../../lib/drawingUpdates.ts'
import { formatShortDateTime, todayInTaipei } from '../../lib/format.ts'
import ErrorText from '../ErrorText.tsx'
import ShareActions from '../ShareActions.tsx'
import '../../styles/drawing-updates.css'

function UnseenCrew({ caseData, crew }: { caseData: Case; crew: CrewDrawingStatus }) {
  const [token, setToken] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const name = crewLabel(crew)

  async function prepare() {
    setBusy(true)
    try {
      setToken((await api.crewAssignmentLink(crew.assignmentId)).token)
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
          <span className="muted">{crewDrawingStatusText(crew, todayInTaipei())}</span>
        </span>
        {!token && (
          <button type="button" className="button button--secondary button--small" disabled={busy} aria-label={`LINE 傳給${name}`} onClick={() => void prepare()}>
            LINE 傳給師傅
          </button>
        )}
      </div>
      <ErrorText message={error} />
      {token && <ShareActions reveal token={token} title={`告訴${name}圖面更新了`} message={drawingUpdateMessage(caseData, crew)} previewLabel="預覽師傅畫面" />}
    </li>
  )
}

function DrawingCrewViews({ caseData, latest, crewViews }: { caseData: Case; latest: CaseDocument; crewViews: CaseDrawingViews }) {
  const affected = crewViews.crews.filter((crew) => crew.groupId === latest.groupId)
  const unseen = crewsNotSeen(affected, latest.groupId)
  const records = crewViews.views.filter((view) => view.groupId === latest.groupId)
  if (affected.length === 0 && records.length === 0) {
    return latest.needsCrewCheck ? <p className="muted">這次改版影響的工種，目前沒有還沒完工的師傅。</p> : null
  }
  return (
    <section className="drawing-crews" aria-label={`${latest.title}師傅看過新版了嗎`}>
      {affected.length > 0 && (
        <p>
          {unseen.length > 0 ? (
            <span className="badge badge--attention">還有 {unseen.length} 組師傅沒看過新版</span>
          ) : (
            <span className="badge badge--confirmed">師傅都看過第 {latest.version} 版</span>
          )}
        </p>
      )}
      {unseen.length > 0 && (
        <ul className="drawing-crews__list">
          {unseen.map((crew) => (
            <UnseenCrew key={crew.assignmentId} caseData={caseData} crew={crew} />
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
