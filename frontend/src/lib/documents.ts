import type { Case, CaseDocument, DocumentApproval, DocumentCategory } from '../api/types.ts'
import { clientGreeting, type MessageCase } from './clientMessages.ts'
import { monthDay } from './moneyLineState.ts'

export const documentCategories: { key: DocumentCategory; label: string }[] = [
  { key: 'drawing', label: '圖面' },
  { key: 'contract', label: '合約' },
  { key: 'other', label: '其他' },
]

export function categoryLabel(category: DocumentCategory): string {
  return documentCategories.find((c) => c.key === category)?.label ?? '其他'
}

export function titleFromFileName(name: string): string {
  const dot = name.lastIndexOf('.')
  return (dot > 0 ? name.slice(0, dot) : name).trim()
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024 * 1024) {
    return `${Math.max(1, Math.round(bytes / 1024))} KB`
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

export type DocumentGroup = { latest: CaseDocument; older: CaseDocument[] }

export function groupDocuments(documents: CaseDocument[]): DocumentGroup[] {
  const byGroup = new Map<number, CaseDocument[]>()
  for (const document of documents) {
    byGroup.set(document.groupId, [...(byGroup.get(document.groupId) ?? []), document])
  }
  const groups = [...byGroup.values()].map((versions) => {
    const sorted = [...versions].sort((a, b) => b.version - a.version)
    return { latest: sorted[0], older: sorted.slice(1) }
  })
  return groups.sort((a, b) => b.latest.createdAt.localeCompare(a.latest.createdAt) || b.latest.id - a.latest.id)
}

export function documentMessage(caseData: Pick<Case, 'name'>, document: Pick<CaseDocument, 'title' | 'version' | 'category'>): string {
  return `${caseData.name} 最新版${categoryLabel(document.category)}：${document.title}（第 ${document.version} 版）\n連結會一直顯示最新版本，請以這份為準。`
}

export function documentLabel(document: Pick<CaseDocument, 'title' | 'version'>): string {
  return `${document.title} 第 ${document.version} 版`
}

export function drawingApprovalMessage(caseData: MessageCase, document: Pick<CaseDocument, 'title' | 'version'>): string {
  return `${clientGreeting(caseData)}，「${caseData.name}」的${documentLabel(document)}請您過目，確認沒問題的話麻煩在連結上打名字簽名，之後施工就照這一版進行：`
}

export function taipeiDate(iso: string): string {
  return new Date(iso).toLocaleDateString('en-CA', { timeZone: 'Asia/Taipei' })
}

export function confirmedLabel(document: Pick<CaseDocument, 'version'>, approval: Pick<DocumentApproval, 'confirmedAt'>): string {
  return approval.confirmedAt ? `業主已確認 v${document.version}（${monthDay(taipeiDate(approval.confirmedAt))}）` : ''
}

export function lastConfirmed(versions: CaseDocument[]): CaseDocument | undefined {
  return versions.find((version) => version.approval?.confirmedAt)
}
