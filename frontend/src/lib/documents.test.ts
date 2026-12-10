import { describe, expect, it } from 'vitest'
import type { CaseDocument } from '../api/types.ts'
import { documentMessage, formatFileSize, groupDocuments, titleFromFileName } from './documents.ts'

function doc(id: number, groupId: number, version: number, createdAt: string): CaseDocument {
  return {
    id,
    caseId: 1,
    groupId,
    title: `圖 ${groupId}`,
    category: 'drawing',
    version,
    contentType: 'application/pdf',
    size: 1000,
    note: '',
    clientVisible: true,
    createdAt,
    latest: false,
  }
}

describe('groupDocuments', () => {
  it('puts the highest version first and orders groups by latest upload', () => {
    const groups = groupDocuments([
      doc(1, 1, 1, '2026-12-01T00:00:00Z'),
      doc(2, 2, 1, '2026-12-02T00:00:00Z'),
      doc(3, 1, 2, '2026-12-03T00:00:00Z'),
    ])
    expect(groups.map((g) => g.latest.id)).toEqual([3, 2])
    expect(groups[0].older.map((d) => d.id)).toEqual([1])
    expect(groups[1].older).toEqual([])
  })
})

describe('document helpers', () => {
  it('drops the extension from file names', () => {
    expect(titleFromFileName('平面配置圖.v2.pdf')).toBe('平面配置圖.v2')
    expect(titleFromFileName('.hidden')).toBe('.hidden')
  })

  it('formats sizes', () => {
    expect(formatFileSize(300)).toBe('1 KB')
    expect(formatFileSize(2 * 1024 * 1024 + 300000)).toBe('2.3 MB')
  })

  it('writes a crew message naming the version', () => {
    expect(documentMessage({ name: '王宅' }, { title: '水電配置圖', version: 3, category: 'drawing' })).toBe(
      '王宅 最新版圖面：水電配置圖（第 3 版）\n連結會一直顯示最新版本，請以這份為準。',
    )
  })
})
