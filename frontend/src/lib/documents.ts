import type { Case, CaseDocument, DocumentCategory } from '../api/types.ts'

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
