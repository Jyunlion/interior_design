import { api } from '../api/client.ts'
import { drawingApprovalReminderMessage, selectionsReminderMessage, needsReminderMessage } from './clientReminders.ts'
import { drawingApprovalMessage } from './documents.ts'
import { drawingUpdateMessage } from './drawingUpdates.ts'
import { selectionsMessage } from './clientMessages.ts'
import { cabinetsMessage, openCabinets } from './cabinets.ts'
import { doorsMessage, openDoors } from './doors.ts'
import { airconsMessage, openAircons } from './aircons.ts'
import { lightsMessage, openLights } from './lights.ts'
import { cabinetsReminderMessage, doorsReminderMessage, airconsReminderMessage, lightsReminderMessage, outletsReminderMessage } from './listReminders.ts'
import { listNames } from './clientListNames.ts'
import type { ListKind } from './casePlaces.ts'
import { openListMessage } from './openListMessage.ts'
import type { OpenRow } from './openRows.ts'
import { needsMessage } from './needs.ts'
import { outletsMessage, openOutlets } from './outlets.ts'
import { vendorDeliveryMessage } from './materialOrders.ts'
import { shareUrl } from './share.ts'
import { casePageApi } from '../api/casePage.ts'
import { designApi } from '../api/design.ts'
import { selectionsApi } from '../api/selections.ts'
import { needsApi, outletsApi, cabinetsApi, lightsApi, doorsApi, airconsApi } from '../api/clientLists.ts'
import type { Case, ReadinessGap } from '../api/types.ts'
import { ApiError } from '../api/request.ts'
import { recordLinkSent } from './sentLinks.ts'

export type GapShare = { token?: string; title: string; message: string; previewLabel?: string; onShared?: () => Promise<unknown> }

export async function selectionsShare(caseData: Case, sent: boolean): Promise<GapShare> {
  const { token } = await selectionsApi.selectionsLink(caseData.id)
  if (!sent) {
    return { token, title: '選材確認連結', message: selectionsMessage(caseData, caseData.summary.selectionDecisions), onShared: () => recordLinkSent(token) }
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
    return { token, title: '請業主簽圖面', message: drawingApprovalMessage(caseData, latest), onShared: () => recordLinkSent(token) }
  }
  const message = drawingApprovalReminderMessage(caseData, gap.names?.[0] ?? '圖面', shareUrl(token))
  return { token, title: '提醒業主簽圖面', message, onShared: () => api.recordDocumentApprovalReminder(documentId) }
}

type ListShareCalls<S> = { share: (caseId: number) => Promise<S>; recordReminder: (caseId: number) => Promise<unknown> }

type SharedList<S> = {
  name: string
  calls: ListShareCalls<S>
  message: (caseData: Case, again: boolean) => string
  reminder: (caseData: Case, link: string) => string
  decided: (list: S) => { rows: OpenRow[]; total: number }
}

function sharesOf<S extends { shareToken: string; confirmations: unknown[] }>({ name, calls, message, reminder, decided }: SharedList<S>) {
  return async (caseData: Case, sent: boolean): Promise<GapShare> => {
    const list = await calls.share(caseData.id)
    const token = list.shareToken
    if (sent) {
      return { token, title: `提醒業主確認${name}`, message: reminder(caseData, shareUrl(token)), onShared: () => calls.recordReminder(caseData.id) }
    }
    const { rows, total } = decided(list)
    const again = list.confirmations.length > 0
    return { token, title: `傳${name}給業主`, message: rows.length > 0 ? openListMessage(caseData, name, rows, total, again) : message(caseData, again), onShared: () => recordLinkSent(token) }
  }
}

const sharedLists = {
  needs: sharesOf({ name: listNames.needs, calls: needsApi, message: needsMessage, reminder: needsReminderMessage, decided: ({ needs }) => ({ rows: [], total: needs.length }) }),
  outlets: sharesOf({ name: listNames.outlets, calls: outletsApi, message: outletsMessage, reminder: outletsReminderMessage, decided: ({ outlets }) => ({ rows: openOutlets(outlets), total: outlets.length }) }),
  cabinets: sharesOf({ name: listNames.cabinets, calls: cabinetsApi, message: cabinetsMessage, reminder: cabinetsReminderMessage, decided: ({ cabinets }) => ({ rows: openCabinets(cabinets), total: cabinets.length }) }),
  lights: sharesOf({ name: listNames.lights, calls: lightsApi, message: lightsMessage, reminder: lightsReminderMessage, decided: ({ lights }) => ({ rows: openLights(lights), total: lights.length }) }),
  doors: sharesOf({ name: listNames.doors, calls: doorsApi, message: doorsMessage, reminder: doorsReminderMessage, decided: ({ doors }) => ({ rows: openDoors(doors), total: doors.length }) }),
  aircons: sharesOf({ name: listNames.aircons, calls: airconsApi, message: airconsMessage, reminder: airconsReminderMessage, decided: ({ aircons }) => ({ rows: openAircons(aircons), total: aircons.length }) }),
}

export function listShare(caseData: Case, kind: ListKind, sent: boolean): Promise<GapShare> {
  return sharedLists[kind](caseData, sent)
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
