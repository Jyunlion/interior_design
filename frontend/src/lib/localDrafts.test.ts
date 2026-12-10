import { afterEach, describe, expect, it } from 'vitest'
import { clearLocalSiteLog, loadLocalSiteLog, saveLocalSiteLog } from './localDrafts.ts'

describe('local site log drafts', () => {
  afterEach(() => localStorage.clear())

  it('keeps unsaved text and photos per case until cleared', () => {
    saveLocalSiteLog(3, { logDate: '2026-12-10', summary: '水電配管', concealedWork: true, photoIds: [5] }, new Date('2026-12-10T06:00:00Z'))
    expect(loadLocalSiteLog(3)).toEqual({ logDate: '2026-12-10', summary: '水電配管', concealedWork: true, photoIds: [5], savedAt: '2026-12-10T06:00:00.000Z' })
    expect(loadLocalSiteLog(4)).toBeNull()
    clearLocalSiteLog(3)
    expect(loadLocalSiteLog(3)).toBeNull()
  })

  it('drops the draft once text and photos are both empty', () => {
    saveLocalSiteLog(3, { logDate: '2026-12-10', summary: '水電', concealedWork: false, photoIds: [] })
    saveLocalSiteLog(3, { logDate: '2026-12-10', summary: '  ', concealedWork: false, photoIds: [] })
    expect(loadLocalSiteLog(3)).toBeNull()
  })

  it('ignores malformed stored values', () => {
    localStorage.setItem('siteLogDraft:3', '{"summary":1}')
    expect(loadLocalSiteLog(3)).toBeNull()
    localStorage.setItem('siteLogDraft:3', 'not json')
    expect(loadLocalSiteLog(3)).toBeNull()
  })
})
