import { describe, expect, it } from 'vitest'
import { autoBackupWarningText, backupReminderText, latestBackupAt } from './backup.ts'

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
    expect(latestBackupAt({ lastExportAt: null, lastAutoBackupAt: null })).toBeNull()
    expect(latestBackupAt({ lastExportAt: '2026-11-01T00:00:00Z', lastAutoBackupAt: null })).toBe('2026-11-01T00:00:00Z')
    expect(latestBackupAt({ lastExportAt: '2026-11-01T00:00:00Z', lastAutoBackupAt: '2026-12-10T23:00:00Z' })).toBe('2026-12-10T23:00:00Z')
    expect(latestBackupAt({ lastExportAt: '2026-12-11T01:00:00Z', lastAutoBackupAt: '2026-12-10T23:00:00Z' })).toBe('2026-12-11T01:00:00Z')
  })
})

describe('autoBackupWarningText', () => {
  it('stays quiet while automatic backups are healthy', () => {
    expect(autoBackupWarningText({ autoBackupHealth: 'ok', autoBackupDaysWithoutSuccess: null })).toBe('')
  })

  it('counts the days without a successful automatic backup', () => {
    expect(autoBackupWarningText({ autoBackupHealth: 'stale', autoBackupDaysWithoutSuccess: 2 })).toBe('自動備份已經 2 天沒有成功，請檢查排程或先手動下載備份')
    expect(autoBackupWarningText({ autoBackupHealth: 'failing', autoBackupDaysWithoutSuccess: 1 })).toBe('自動備份已經 1 天沒有成功，請檢查排程或先手動下載備份')
  })

  it('reports a failure on the same day or before any success', () => {
    expect(autoBackupWarningText({ autoBackupHealth: 'failing', autoBackupDaysWithoutSuccess: 0 })).toBe('自動備份最近一次失敗，請檢查排程或先手動下載備份')
    expect(autoBackupWarningText({ autoBackupHealth: 'failing', autoBackupDaysWithoutSuccess: null })).toBe('自動備份最近一次失敗，請檢查排程或先手動下載備份')
  })
})
