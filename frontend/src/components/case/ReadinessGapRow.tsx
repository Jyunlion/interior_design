import { useState } from 'react'
import { Link } from 'react-router'
import { api } from '../../api/client.ts'
import type { Case, ReadinessGap } from '../../api/types.ts'
import { drawingApprovalReminderMessage, selectionsReminderMessage, needsReminderMessage } from '../../lib/clientReminders.ts'
import { drawingApprovalMessage } from '../../lib/documents.ts'
import { drawingUpdateMessage } from '../../lib/drawingUpdates.ts'
import { selectionsMessage } from '../../lib/clientMessages.ts'
import { delayRiskAnchor } from '../../lib/delayRisk.ts'
import { cabinetsMessage } from '../../lib/cabinets.ts'
import { lightsMessage } from '../../lib/lights.ts'
import { cabinetsReminderMessage, lightsReminderMessage, outletsReminderMessage } from '../../lib/listReminders.ts'
import { finalPath } from '../../lib/listEntry.ts'
import { needsMessage } from '../../lib/needs.ts'
import { outletsMessage } from '../../lib/outlets.ts'
import { photoListAnchor } from '../../lib/photoLists.ts'
import { todayInTaipei } from '../../lib/format.ts'
import { vendorDeliveryMessage } from '../../lib/materialOrders.ts'
import { shareUrl } from '../../lib/share.ts'
import ErrorText from '../ErrorText.tsx'
import ShareActions from '../ShareActions.tsx'
import '../../styles/crew-readiness.css'
import { casePageApi } from '../../api/casePage.ts'
import { casesApi } from '../../api/cases.ts'
import { designApi } from '../../api/design.ts'
import { selectionsApi } from '../../api/selections.ts'
import { needsApi, outletsApi, cabinetsApi, lightsApi } from '../../api/clientLists.ts'
import { ApiError, errorMessage } from '../../api/request.ts'
import { drawingSetPath, siteKeysAnchor, listPath, scheduleAnchor, crewIssuesAnchor } from '../../lib/casePlaces.ts'
import { addDays, formatDay } from '../../lib/dateText.ts'
import { keyPerson } from '../../lib/keyPlace.ts'
import { askClientForKeys, passOnTo } from '../../lib/siteKeys.ts'
import { drawingsOnLineLabel, readinessGapText } from '../../lib/readinessGaps.ts'

type Share = { token?: string; title: string; message: string; previewLabel?: string; onShared?: () => Promise<unknown> }

type GapAction = { label: string; prepare: () => Promise<Share> } | { label: string; anchor: string } | { label: string; to: string }

async function selectionsShare(caseData: Case, sent: boolean): Promise<Share> {
  const { token } = await selectionsApi.selectionsLink(caseData.id)
  if (!sent) {
    return { token, title: '選材確認連結', message: selectionsMessage(caseData), onShared: () => casesApi.recordShareLinkSent(token) }
  }
  const message = selectionsReminderMessage(caseData, caseData.summary.pendingSelections, shareUrl(token), caseData.summary.selectionDecisions)
  return { token, title: '提醒業主確認選材', message, onShared: () => api.recordSelectionsReminder(caseData.id) }
}

async function drawingShare(caseData: Case, gap: ReadinessGap): Promise<Share> {
  const documentId = gap.id ?? 0
  const { token } = await designApi.requestDocumentApproval(documentId)
  if (!gap.sent) {
    const latest = (await casePageApi.listDocuments(caseData.id)).find((document) => document.id === documentId)
    if (!latest) {
      throw new ApiError(404, 'not_found', '這份圖面已經刪除，請重新整理')
    }
    return { token, title: '請業主簽圖面', message: drawingApprovalMessage(caseData, latest), onShared: () => casesApi.recordShareLinkSent(token) }
  }
  const message = drawingApprovalReminderMessage(caseData, gap.names?.[0] ?? '圖面', shareUrl(token))
  return { token, title: '提醒業主簽圖面', message, onShared: () => api.recordDocumentApprovalReminder(documentId) }
}

const sharedLists = {
  needs: { name: '需求清單', calls: needsApi, message: needsMessage, reminder: needsReminderMessage },
  outlets: { name: '開關插座表', calls: outletsApi, message: outletsMessage, reminder: outletsReminderMessage },
  cabinets: { name: '櫃體表', calls: cabinetsApi, message: cabinetsMessage, reminder: cabinetsReminderMessage },
  lights: { name: '燈具表', calls: lightsApi, message: lightsMessage, reminder: lightsReminderMessage },
}

async function listShare(caseData: Case, kind: keyof typeof sharedLists, sent: boolean): Promise<Share> {
  const { name, calls, message, reminder } = sharedLists[kind]
  const list = await calls.share(caseData.id)
  const token = list.shareToken
  if (!sent) {
    return { token, title: `傳${name}給業主`, message: message(caseData, list.confirmations.length > 0), onShared: () => casesApi.recordShareLinkSent(token) }
  }
  return { token, title: `提醒業主確認${name}`, message: reminder(caseData, shareUrl(token)), onShared: () => calls.recordReminder(caseData.id) }
}

async function vendorShare(caseData: Case, gap: ReadinessGap): Promise<Share> {
  const { orders } = await casePageApi.listMaterialOrders(caseData.id)
  const order = orders.find((candidate) => candidate.id === gap.id)
  if (!order) {
    throw new ApiError(404, 'not_found', '這筆下訂已經刪除，請重新整理')
  }
  return { title: '問廠商什麼時候到', message: vendorDeliveryMessage(caseData, order) }
}

async function drawingUpdateShare(caseData: Case, assignmentId: number, gap: ReadinessGap): Promise<Share> {
  const { crews } = await casePageApi.listDrawingViews(caseData.id)
  const crew = crews.find((candidate) => candidate.assignmentId === assignmentId && candidate.documentId === gap.id)
  if (!crew || crew.state === 'seen') {
    throw new ApiError(409, 'wrong_state', '這份圖面師傅已經看過，請重新整理')
  }
  const { token } = await casePageApi.crewAssignmentLink(assignmentId)
  return { token, title: '告訴師傅圖面更新了', message: drawingUpdateMessage(caseData, crew), previewLabel: '預覽師傅畫面' }
}

function keysAction(caseData: Case, assignmentId: number, { holder, names = [] }: ReadinessGap, startsOn: string): GapAction {
  const today = todayInTaipei()
  const day = startsOn === today ? '今天' : startsOn === addDays(today, 1) ? '明天' : formatDay(startsOn)
  const entering = caseData.summary.crewReadiness?.find((crew) => crew.assignmentId === assignmentId)
  if (holder?.kind === 'crew') {
    return { label: 'LINE 請他交接', prepare: async () => ({ title: `請${keyPerson(holder.name)}交鑰匙`, message: passOnTo(caseData.name, holder.name, names, entering?.crewName || `${entering?.trade ?? ''}師傅`, day) }) }
  }
  if (holder?.kind === 'client') {
    return { label: 'LINE 跟業主拿', prepare: async () => ({ title: '跟業主拿鑰匙', message: askClientForKeys(caseData, names, day) }) }
  }
  return { label: '記交接', anchor: siteKeysAnchor }
}

function gapAction(caseData: Case, assignmentId: number, gap: ReadinessGap, startsOn: string, screen = finalPath(caseData.id)): GapAction | null {
  switch (gap.kind) {
    case 'selections':
      return { label: gap.sent ? 'LINE 提醒業主' : 'LINE 傳給業主', prepare: () => selectionsShare(caseData, Boolean(gap.sent)) }
    case 'selection_options':
      return { label: '補選項', to: `/cases/${caseData.id}?tab=selections` }
    case 'drawing':
      return { label: gap.sent ? 'LINE 提醒業主' : 'LINE 傳給業主', prepare: () => drawingShare(caseData, gap) }
    case 'drawing_missing':
      return { label: '補圖', to: drawingSetPath(caseData.id) }
    case 'needs':
    case 'outlets':
    case 'cabinets':
    case 'lights': {
      const { kind } = gap
      if (gap.asked && !gap.edited) {
        return { label: '去看', to: listPath(kind, caseData.id) }
      }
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
    case 'quote':
      return { label: '看報價', to: screen }
    case 'proposal':
      return { label: gap.asked ? '去改' : '看提案', to: screen }
    case 'change_order':
      return { label: '看變更單', to: screen }
    case 'needs_review':
    case 'outlets_review':
    case 'cabinets_review':
    case 'lights_review':
      return { label: '去看', to: screen }
    case 'sizes':
      return { label: '請業主填', to: screen }
    case 'sizes_changed':
      return { label: '看尺寸', to: screen }
    case 'selection_price':
      return { label: gap.beforeSigning ? '看這一項' : '做變更單', to: screen }
    case 'keys':
      return keysAction(caseData, assignmentId, gap, startsOn)
    case 'crew':
      return null
  }
}

type GapRowProps = { caseData: Case; assignmentId: number; gap: ReadinessGap; startsOn: string; screen?: string; row?: { title: string; note: string }; onChanged?: () => void; onRemindersOff?: () => Promise<unknown> }

function ReadinessGapRow({ caseData, assignmentId, gap, startsOn, screen, row, onChanged, onRemindersOff }: GapRowProps) {
  const [share, setShare] = useState<Share | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const text = readinessGapText(gap, startsOn, todayInTaipei())
  const action = gapAction(caseData, assignmentId, gap, startsOn, screen)
  const shown = row ? (
    <>
      <span className="final-row__title">{row.title}</span>
      <span className="final-row__note">{row.note}</span>
    </>
  ) : (
    text
  )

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
        {screen && action && 'prepare' in action ? (
          <Link className="crew-readiness__text final-open__screen" to={screen}>
            {shown}
          </Link>
        ) : (
          <span className="crew-readiness__text">{shown}</span>
        )}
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
          <button type="button" className="button button--secondary button--small" disabled={busy} aria-label={`${action.label}：${text}`} onClick={() => void attempt(async () => setShare(await action.prepare()))}>
            {action.label}
          </button>
        )}
      </div>
      {onRemindersOff && gap.kind === 'drawing_missing' && (
        <button type="button" className="button button--quiet button--small" disabled={busy} onClick={() => void attempt(async () => void (await onRemindersOff()))}>
          {drawingsOnLineLabel}
        </button>
      )}
      <ErrorText message={error} />
      {share && <ShareActions reveal token={share.token} title={share.title} message={share.message} previewLabel={share.previewLabel} onShared={share.onShared && (() => recordShared(share.onShared!))} />}
      {share && gap.kind === 'keys' && (
        <a className="button button--quiet button--small" href={`#${siteKeysAnchor}`}>
          交了就記一下 ›
        </a>
      )}
    </li>
  )
}

export default ReadinessGapRow
