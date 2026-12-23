import { useState } from 'react'
import { Link } from 'react-router'
import { ApiError, api, cabinetsApi, errorMessage, outletsApi } from '../../api/client.ts'
import type { Case, CrewReadiness, ReadinessGap } from '../../api/types.ts'
import { drawingApprovalReminderMessage, selectionsReminderMessage } from '../../lib/clientReminders.ts'
import { drawingApprovalMessage } from '../../lib/documents.ts'
import { drawingUpdateMessage } from '../../lib/drawingUpdates.ts'
import { selectionsMessage } from '../../lib/clientMessages.ts'
import { crewIssuesAnchor } from '../../lib/crewIssues.ts'
import { readinessGapText, startsSoon } from '../../lib/crewReadiness.ts'
import { delayRiskAnchor } from '../../lib/delayRisk.ts'
import { cabinetsMessage, cabinetsReminderMessage } from '../../lib/cabinets.ts'
import { outletsMessage, outletsReminderMessage } from '../../lib/outlets.ts'
import { photoListAnchor } from '../../lib/photoLists.ts'
import { todayInTaipei } from '../../lib/format.ts'
import { vendorDeliveryMessage } from '../../lib/materialOrders.ts'
import { scheduleAnchor } from '../../lib/schedule.ts'
import { shareUrl } from '../../lib/share.ts'
import ErrorText from '../ErrorText.tsx'
import ShareActions from '../ShareActions.tsx'
import '../../styles/crew-readiness.css'

type Share = { token?: string; title: string; message: string; previewLabel?: string; onShared?: () => Promise<unknown> }

type GapAction = { label: string; prepare: () => Promise<Share> } | { label: string; anchor: string } | { label: string; to: string }

type Props = {
  caseData: Case
  readiness: CrewReadiness
  crewStatus?: string
  onSendToCrew?: () => void
  onChanged?: () => void
}

async function selectionsShare(caseData: Case, sent: boolean): Promise<Share> {
  const { token } = await api.selectionsLink(caseData.id)
  if (!sent) {
    return { token, title: '選材確認連結', message: selectionsMessage(caseData), onShared: () => api.recordShareLinkSent(token) }
  }
  const message = selectionsReminderMessage(caseData, caseData.summary.pendingSelections, shareUrl(token), caseData.summary.selectionDecisions)
  return { token, title: '提醒業主確認選材', message, onShared: () => api.recordSelectionsReminder(caseData.id) }
}

async function drawingShare(caseData: Case, gap: ReadinessGap): Promise<Share> {
  const documentId = gap.id ?? 0
  const { token } = await api.requestDocumentApproval(documentId)
  if (!gap.sent) {
    const latest = (await api.listDocuments(caseData.id)).find((document) => document.id === documentId)
    if (!latest) {
      throw new ApiError(404, 'not_found', '這份圖面已經刪除，請重新整理')
    }
    return { token, title: '請業主簽圖面', message: drawingApprovalMessage(caseData, latest), onShared: () => api.recordShareLinkSent(token) }
  }
  const message = drawingApprovalReminderMessage(caseData, gap.names?.[0] ?? '圖面', shareUrl(token))
  return { token, title: '提醒業主簽圖面', message, onShared: () => api.recordDocumentApprovalReminder(documentId) }
}

const sharedLists = {
  outlets: { name: '開關插座表', calls: outletsApi, message: outletsMessage, reminder: outletsReminderMessage },
  cabinets: { name: '櫃體表', calls: cabinetsApi, message: cabinetsMessage, reminder: cabinetsReminderMessage },
}

async function listShare(caseData: Case, kind: keyof typeof sharedLists, sent: boolean): Promise<Share> {
  const { name, calls, message, reminder } = sharedLists[kind]
  const list = await calls.share(caseData.id)
  const token = list.shareToken
  if (!sent) {
    return { token, title: `傳${name}給業主`, message: message(caseData, list.confirmations.length > 0), onShared: () => api.recordShareLinkSent(token) }
  }
  return { token, title: `提醒業主確認${name}`, message: reminder(caseData, shareUrl(token)), onShared: () => calls.recordReminder(caseData.id) }
}

async function vendorShare(caseData: Case, gap: ReadinessGap): Promise<Share> {
  const { orders } = await api.listMaterialOrders(caseData.id)
  const order = orders.find((candidate) => candidate.id === gap.id)
  if (!order) {
    throw new ApiError(404, 'not_found', '這筆下訂已經刪除，請重新整理')
  }
  return { title: '問廠商什麼時候到', message: vendorDeliveryMessage(caseData, order) }
}

async function drawingUpdateShare(caseData: Case, assignmentId: number, gap: ReadinessGap): Promise<Share> {
  const { crews } = await api.listDrawingViews(caseData.id)
  const crew = crews.find((candidate) => candidate.assignmentId === assignmentId && candidate.documentId === gap.id)
  if (!crew || crew.state === 'seen') {
    throw new ApiError(409, 'wrong_state', '這份圖面師傅已經看過，請重新整理')
  }
  const { token } = await api.crewAssignmentLink(assignmentId)
  return { token, title: '告訴師傅圖面更新了', message: drawingUpdateMessage(caseData, crew), previewLabel: '預覽師傅畫面' }
}

function gapAction(caseData: Case, assignmentId: number, gap: ReadinessGap): GapAction | null {
  switch (gap.kind) {
    case 'selections':
      return { label: gap.sent ? 'LINE 提醒業主' : 'LINE 傳給業主', prepare: () => selectionsShare(caseData, Boolean(gap.sent)) }
    case 'selection_options':
      return { label: '補選項', to: `/cases/${caseData.id}?tab=selections` }
    case 'drawing':
      return { label: gap.sent ? 'LINE 提醒業主' : 'LINE 傳給業主', prepare: () => drawingShare(caseData, gap) }
    case 'outlets':
    case 'cabinets': {
      const { kind } = gap
      return { label: gap.sent ? 'LINE 提醒業主' : 'LINE 傳給業主', prepare: () => listShare(caseData, kind, Boolean(gap.sent)) }
    }
    case 'material':
      return { label: 'LINE 問廠商', prepare: () => vendorShare(caseData, gap) }
    case 'rework':
      return { label: `看${gap.trade}`, anchor: scheduleAnchor(gap.id ?? 0) }
    case 'unreported': {
      const listed = caseData.summary.delayRisks?.some((risk) => risk.kind === 'unreported' && risk.assignmentId === gap.id)
      return { label: `看${gap.trade}`, anchor: listed ? delayRiskAnchor : scheduleAnchor(gap.id ?? 0) }
    }
    case 'photos':
      return { label: '補照片', anchor: photoListAnchor(gap.id ?? 0) }
    case 'issue':
      return { label: '看問題', anchor: crewIssuesAnchor }
    case 'drawing_update':
      return { label: 'LINE 傳給師傅', prepare: () => drawingUpdateShare(caseData, assignmentId, gap) }
    case 'crew':
      return null
  }
}

type GapRowProps = { caseData: Case; assignmentId: number; gap: ReadinessGap; startsOn: string; onChanged?: () => void }

function GapRow({ caseData, assignmentId, gap, startsOn, onChanged }: GapRowProps) {
  const [share, setShare] = useState<Share | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const text = readinessGapText(gap, startsOn, todayInTaipei())
  const action = gapAction(caseData, assignmentId, gap)

  async function attempt(work: () => Promise<void>) {
    setBusy(true)
    try {
      await work()
      setError('')
    } catch (failure) {
      setError(errorMessage(failure))
    } finally {
      setBusy(false)
    }
  }

  function recordShared(record: () => Promise<unknown>) {
    void attempt(async () => {
      await record()
      onChanged?.()
    })
  }

  return (
    <li className="crew-readiness__gap">
      <div className="crew-readiness__line">
        <span className="crew-readiness__text">{text}</span>
        {action && 'anchor' in action && (
          <a className="button button--quiet button--small" href={`#${action.anchor}`}>
            {action.label}
          </a>
        )}
        {action && 'to' in action && (
          <Link className="button button--quiet button--small" to={action.to}>
            {action.label}
          </Link>
        )}
        {action && 'prepare' in action && !share && (
          <button type="button" className="button button--line button--small" disabled={busy} aria-label={`${action.label}：${text}`} onClick={() => void attempt(async () => setShare(await action.prepare()))}>
            {action.label}
          </button>
        )}
      </div>
      <ErrorText message={error} />
      {share && <ShareActions reveal token={share.token} title={share.title} message={share.message} previewLabel={share.previewLabel} onShared={share.onShared && (() => recordShared(share.onShared!))} />}
    </li>
  )
}

function CrewReadinessGaps({ caseData, readiness, crewStatus, onSendToCrew, onChanged }: Props) {
  return (
    <section className={`crew-readiness notice stack${startsSoon(readiness.startsOn, todayInTaipei()) ? ' notice--warning' : ''}`} aria-label={`${readiness.trade}進場前還缺`}>
      <strong>進場前還缺 {readiness.gaps.length} 項</strong>
      <ul className="crew-readiness__gaps">
        {readiness.gaps.map((gap) =>
          gap.kind === 'crew' ? (
            <li key="crew" className="crew-readiness__line">
              <span className="crew-readiness__text">{crewStatus || readinessGapText(gap, readiness.startsOn, '')}</span>
              {onSendToCrew && (
                <button type="button" className="button button--line button--small" onClick={onSendToCrew}>
                  傳給師傅
                </button>
              )}
            </li>
          ) : (
            <GapRow key={`${gap.kind}-${gap.id ?? 0}`} caseData={caseData} assignmentId={readiness.assignmentId} gap={gap} startsOn={readiness.startsOn} onChanged={onChanged} />
          ),
        )}
      </ul>
    </section>
  )
}

export default CrewReadinessGaps
