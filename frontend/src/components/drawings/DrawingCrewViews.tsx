import { useEffect, useState } from 'react'
import type { CaseDocument, CrewDrawingView } from '../../api/types.ts'
import type { SheetCrews, WaitingCrew } from '../../lib/crewDrawingNews.ts'
import { viewRecordText } from '../../lib/drawingUpdates.ts'
import { formatShortDateTime } from '../../lib/format.ts'
import { useLatestCallback } from '../../lib/useLatestCallback.ts'
import ErrorText from '../ErrorText.tsx'
import ShareActions from '../ShareActions.tsx'
import '../../styles/drawing-updates.css'
import { casePageApi } from '../../api/casePage.ts'
import { errorMessage } from '../../api/request.ts'

type UnseenProps = { crew: WaitingCrew; inBar: boolean; asked: boolean }

function UnseenCrew({ crew: { assignmentId, name, status, title, message }, inBar, asked }: UnseenProps) {
  const [token, setToken] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const prepare = useLatestCallback(async () => {
    setBusy(true)
    try {
      setToken((await casePageApi.crewAssignmentLink(assignmentId)).token)
      setError('')
    } catch (failure) {
      setError(errorMessage(failure))
    } finally {
      setBusy(false)
    }
  })

  useEffect(() => {
    if (asked) {
      void prepare()
    }
  }, [asked, prepare])

  return (
    <li className="drawing-crews__crew">
      <div className="drawing-crews__line">
        <span className="drawing-crews__text">
          <strong>{name}</strong>
          <span className="muted">{status}</span>
        </span>
        {!token && !inBar && (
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

type Props = { latest: CaseDocument; onSheet: SheetCrews; views: CrewDrawingView[]; inBar?: number; asked?: number }

function DrawingCrewViews({ latest, onSheet: { version, pins, affected }, views, inBar = 0, asked = 0 }: Props) {
  const records = views.filter((view) => view.groupId === latest.groupId)
  const waiting = [...version, ...pins]
  if (affected === 0 && records.length === 0 && waiting.length === 0) {
    return latest.needsCrewCheck ? <p className="muted">這次改版影響的工種，目前沒有還沒完工的師傅。</p> : null
  }
  return (
    <section className="drawing-crews" aria-label={`${latest.title}師傅看過新版了嗎`}>
      {version.length > 0 && <p className="drawing-state drawing-state--todo">還有 {version.length} 組師傅沒看過新版</p>}
      {pins.length > 0 && <p className="drawing-state drawing-state--todo">還有 {pins.length} 組師傅沒看過圖上改的位置</p>}
      {affected > 0 && waiting.length === 0 && <p className="drawing-state drawing-state--done">師傅都看過第 {latest.version} 版</p>}
      {waiting.length > 0 && (
        <ul className="drawing-crews__list">
          {waiting.map((crew) => (
            <UnseenCrew key={crew.assignmentId} crew={crew} inBar={crew.assignmentId === inBar} asked={crew.assignmentId === asked} />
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
