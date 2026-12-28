import { api } from '../api/client.ts'
import { drawingApprovalReminderMessage, selectionsReminderMessage, needsReminderMessage } from './clientReminders.ts'
import { drawingApprovalMessage } from './documents.ts'
import { drawingUpdateMessage } from './drawingUpdates.ts'
import { selectionsMessage } from './clientMessages.ts'
import { cabinetsMessage } from './cabinets.ts'
import { doorsMessage } from './doors.ts'
import { airconsMessage } from './aircons.ts'
import { lightsMessage } from './lights.ts'
import { cabinetsReminderMessage, doorsReminderMessage, airconsReminderMessage, lightsReminderMessage, outletsReminderMessage } from './listReminders.ts'
import { needsMessage } from './needs.ts'
import { outletsMessage } from './outlets.ts'
import { vendorDeliveryMessage } from './materialOrders.ts'
import { shareUrl } from './share.ts'
import { casePageApi } from '../api/casePage.ts'
import { casesApi } from '../api/cases.ts'
import { designApi } from '../api/design.ts'
import { selectionsApi } from '../api/selections.ts'
import { needsApi, outletsApi, cabinetsApi, lightsApi, doorsApi, airconsApi } from '../api/clientLists.ts'
import type { Case, ReadinessGap } from '../api/types.ts'
import { ApiError } from '../api/request.ts'

export type GapShare = { token?: string; title: string; message: string; previewLabel?: string; onShared?: () => Promise<unknown> }

export async function selectionsShare(caseData: Case, sent: boolean): Promise<GapShare> {
  const { token } = await selectionsApi.selectionsLink(caseData.id)
  if (!sent) {
    return { token, title: '選材確認連結', message: selectionsMessage(caseData), onShared: () => casesApi.recordShareLinkSent(token) }
  }
  const message = selectionsReminderMessage(caseData, caseData.summary.pendingSelections, shareUrl(token), caseData.summary.selectionDecisions)
  return { token, title: '提醒業主確認選材', message, onShared: () => api.recordSelectionsReminder(caseData.id) }
}

export async function drawingShare(caseData: Case, gap: ReadinessGap): Promise<GapShare> {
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
  doors: { name: '室內門表', calls: doorsApi, message: doorsMessage, reminder: doorsReminderMessage },
  aircons: { name: '冷氣配置表', calls: airconsApi, message: airconsMessage, reminder: airconsReminderMessage },
}

type SharedList = keyof typeof sharedLists

export async function listShare(caseData: Case, kind: SharedList, sent: boolean): Promise<GapShare> {
  const { name, calls, message, reminder } = sharedLists[kind]
  const list = await calls.share(caseData.id)
  const token = list.shareToken
  if (!sent) {
    return { token, title: `傳${name}給業主`, message: message(caseData, list.confirmations.length > 0), onShared: () => casesApi.recordShareLinkSent(token) }
  }
  return { token, title: `提醒業主確認${name}`, message: reminder(caseData, shareUrl(token)), onShared: () => calls.recordReminder(caseData.id) }
}

export async function vendorShare(caseData: Case, gap: ReadinessGap): Promise<GapShare> {
  const { orders } = await casePageApi.listMaterialOrders(caseData.id)
  const order = orders.find((candidate) => candidate.id === gap.id)
  if (!order) {
    throw new ApiError(404, 'not_found', '這筆下訂已經刪除，請重新整理')
  }
  return { title: '問廠商什麼時候到', message: vendorDeliveryMessage(caseData, order) }
}

export async function drawingUpdateShare(caseData: Case, assignmentId: number, gap: ReadinessGap): Promise<GapShare> {
  const { crews } = await casePageApi.listDrawingViews(caseData.id)
  const crew = crews.find((candidate) => candidate.assignmentId === assignmentId && candidate.documentId === gap.id)
  if (!crew || crew.state === 'seen') {
    throw new ApiError(409, 'wrong_state', '這份圖面師傅已經看過，請重新整理')
  }
  const { token } = await casePageApi.crewAssignmentLink(assignmentId)
  return { token, title: '告訴師傅圖面更新了', message: drawingUpdateMessage(caseData, crew), previewLabel: '預覽師傅畫面' }
}
