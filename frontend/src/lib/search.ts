import type { PhoneAgreementKind, SearchGroup, SearchHit, SearchKind } from '../api/types.ts'
import { agendaPath, meetingAnchor } from './agendaPath.ts'
import { crewIssueStatusLabels } from './crewIssues.ts'
import { materialPath } from './materials.ts'
import { isNeedStatus, needStatusLabel } from './needs.ts'
import { phoneAgreementLabels } from './phoneAgreements.ts'
import { quotePath } from './quoteLinks.ts'
import { spacePath } from './spacePaths.ts'
import { selectionPath } from './selections.ts'
import { surfacesPath } from './surfaces.ts'
import { listPath, schedulePath, crewIssuesPath } from './casePlaces.ts'
import { caseVisitsPath } from './agendaPath.ts'

export const searchKindLabels: Record<SearchKind, string> = {
  case: '案件',
  site_log: '施工日誌',
  change_order: '變更單',
  todo: '待辦',
  meeting: '會議紀錄',
  agenda: '會前準備',
  proposal: '設計提案',
  design_agreement: '設計委託單',
  construction_contract: '工程合約書',
  client_request: '業主需求',
  punch: '驗收缺失',
  repair: '報修',
  crew: '師傅',
  quote_item: '報價項目',
  selection: '選材',
  expense: '支出',
  deposit: '押金',
  crew_request: '師傅叫料',
  crew_issue: '現場問題',
  appointment: '業主到場行程',
  measurement: '丈量尺寸',
  material: '材料庫',
  need: '需求清單',
  outlet: '開關插座表',
  cabinet: '櫃體表',
  light: '燈具表',
  door: '室內門表',
  aircon: '冷氣配置表',
  surface: '面材表',
  phone_agreement: '電話講好的',
}

export const quoteStatusLabels: Record<string, string> = {
  draft: '草稿',
  sent: '等待業主確認',
  confirmed: '業主已確認',
  superseded: '已換新版',
}

const agreementStatusLabels: Record<string, string> = {
  draft: '草稿',
  sent: '等業主簽名',
  confirmed: '業主已簽名',
}

const selectionStatusLabels: Record<string, string> = {
  draft: '待確認',
  confirmed: '業主已確認',
  declined: '業主沒選',
  rejected: '業主都不喜歡',
}

const crewIssueLabels: Record<string, string> = { ...crewIssueStatusLabels, fixing: '等前面的師傅回來改' }

const crewRequestStatusLabels: Record<string, string> = {
  open: '待處理',
  handled: '已處理',
}

const appointmentReplyLabels: Record<string, string> = {
  ok: '業主可以到',
  reschedule: '業主想改時間',
}

const depositStatusLabels: Record<string, string> = {
  held: '未退',
  refunded: '已退回',
}

export function searchHitStatus(kind: SearchKind, hit: SearchHit): string {
  if (kind === 'quote_item') {
    return [`報價第 ${hit.version} 版`, quoteStatusLabels[hit.status] ?? hit.status].join('・')
  }
  if (kind === 'design_agreement' || kind === 'construction_contract') {
    return agreementStatusLabels[hit.status] ?? hit.status
  }
  if (kind === 'need') {
    return isNeedStatus(hit.status) ? needStatusLabel({ text: hit.title, priority: 'want' }, hit.status) : hit.status
  }
  if (kind === 'selection') {
    return selectionStatusLabels[hit.status] ?? hit.status
  }
  if (kind === 'crew_request') {
    return crewRequestStatusLabels[hit.status] ?? hit.status
  }
  if (kind === 'crew_issue') {
    return crewIssueLabels[hit.status] ?? hit.status
  }
  if (kind === 'appointment') {
    return appointmentReplyLabels[hit.status] ?? hit.status
  }
  if (kind === 'phone_agreement') {
    return phoneAgreementLabels[hit.status as PhoneAgreementKind] ?? hit.status
  }
  if (kind === 'deposit') {
    return depositStatusLabels[hit.status] ?? hit.status
  }
  return ''
}

export function searchHitPath(kind: SearchKind, hit: SearchHit): string {
  switch (kind) {
    case 'case':
      return `/cases/${hit.id}`
    case 'site_log':
      return `/cases/${hit.caseId}/site-logs/${hit.id}/edit`
    case 'change_order':
      return `/change-orders/${hit.id}`
    case 'todo':
      return `/cases/${hit.caseId}`
    case 'meeting':
      return `/cases/${hit.caseId}?tab=meetings#${meetingAnchor(hit.id)}`
    case 'agenda':
      return agendaPath(hit.caseId)
    case 'proposal':
      return `/proposals/${hit.id}`
    case 'design_agreement':
      return `/design-agreements/${hit.id}`
    case 'construction_contract':
      return `/construction-contracts/${hit.id}`
    case 'client_request':
      return `/cases/${hit.caseId}?tab=changes`
    case 'punch':
    case 'repair':
      return `/cases/${hit.caseId}?tab=punch`
    case 'crew':
      return `/crews/${hit.id}`
    case 'quote_item':
      return quotePath(hit.parentId, hit.caseId)
    case 'selection':
      return selectionPath(hit.caseId, hit.id)
    case 'expense':
      return `/cases/${hit.caseId}?tab=expenses`
    case 'deposit':
      return `/cases/${hit.caseId}?tab=deposits`
    case 'crew_request':
      return `/cases/${hit.caseId}?tab=logs`
    case 'crew_issue':
      return crewIssuesPath(hit.caseId)
    case 'appointment':
      return caseVisitsPath(hit.caseId)
    case 'measurement':
      return spacePath(hit.caseId, hit.title)
    case 'need':
      return `${listPath('needs', hit.caseId)}?item=${hit.id}`
    case 'outlet':
      return `${listPath('outlets', hit.caseId)}?item=${hit.id}`
    case 'cabinet':
      return `${listPath('cabinets', hit.caseId)}?item=${hit.id}`
    case 'light':
      return `${listPath('lights', hit.caseId)}?item=${hit.id}`
    case 'door':
      return `${listPath('doors', hit.caseId)}?item=${hit.id}`
    case 'aircon':
      return `${listPath('aircons', hit.caseId)}?item=${hit.id}`
    case 'surface':
      return `${surfacesPath(hit.caseId)}?item=${hit.id}`
    case 'material':
      return materialPath(hit.id)
    case 'phone_agreement':
      if (hit.caseId === 0) {
        return `/crews/${hit.parentId}`
      }
      return hit.parentId ? schedulePath(hit.caseId, hit.parentId) : `/cases/${hit.caseId}/history?kind=phone`
  }
}

export type HighlightPart = { text: string; match: boolean }

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

export function highlightParts(text: string, terms: string[]): HighlightPart[] {
  const needles = terms.filter(Boolean).sort((a, b) => b.length - a.length).map(escapeRegExp)
  if (needles.length === 0 || !text) {
    return text ? [{ text, match: false }] : []
  }
  const pattern = new RegExp(`(${needles.join('|')})`, 'gi')
  return text
    .split(pattern)
    .filter(Boolean)
    .map((part) => ({ text: part, match: needles.some((needle) => new RegExp(`^${needle}$`, 'i').test(part)) }))
}

const sampleWords = ['範例', '示範', '教學', '試用']

export function offersSample(query: string, groups: SearchGroup[]): boolean {
  const sampleFound = groups.some(({ kind, hits }) => kind === 'case' && hits.some(({ caseName, title }) => (title || caseName).startsWith('範例')))
  return !sampleFound && sampleWords.some((word) => query.includes(word))
}
