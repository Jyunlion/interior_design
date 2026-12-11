import { describe, expect, it } from 'vitest'
import { backupReminderText, latestBackupAt } from './backup.ts'

describe('backupReminderText', () => {
  it('asks for a first backup', () => {
    expect(backupReminderText(null, new Date('2026-12-10T00:00:00Z'))).toBe('資料還沒備份過，建議下載一份存到自己的雲端硬碟。')
  })

  it('says how long ago the last backup was', () => {
    expect(backupReminderText('2026-11-01T10:00:00Z', new Date('2026-12-10T09:00:00Z'))).toBe('上次備份是 38 天前，之後有新資料，建議再下載一份。')
  })
})

describe('latestBackupAt', () => {
  it('picks the newer of the manual download and the automatic backup', () => {
    expect(latestBackupAt({ lastExportAt: null, lastAutoBackupAt: null, due: true })).toBeNull()
    expect(latestBackupAt({ lastExportAt: '2026-11-01T00:00:00Z', lastAutoBackupAt: null, due: false })).toBe('2026-11-01T00:00:00Z')
    expect(latestBackupAt({ lastExportAt: '2026-11-01T00:00:00Z', lastAutoBackupAt: '2026-12-10T23:00:00Z', due: false })).toBe('2026-12-10T23:00:00Z')
    expect(latestBackupAt({ lastExportAt: '2026-12-11T01:00:00Z', lastAutoBackupAt: '2026-12-10T23:00:00Z', due: false })).toBe('2026-12-11T01:00:00Z')
  })
})
