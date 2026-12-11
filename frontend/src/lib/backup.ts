import type { BackupStatus } from '../api/types.ts'

export function latestBackupAt(status: Pick<BackupStatus, 'lastExportAt' | 'lastAutoBackupAt'>): string | null {
  const dates = [status.lastExportAt, status.lastAutoBackupAt].filter((date): date is string => Boolean(date))
  if (dates.length === 0) {
    return null
  }
  return dates.reduce((latest, date) => (new Date(date) > new Date(latest) ? date : latest))
}

export function backupReminderText(lastExportAt: string | null, now: Date): string {
  if (!lastExportAt) {
    return '資料還沒備份過，建議下載一份存到自己的雲端硬碟。'
  }
  const days = Math.floor((now.getTime() - new Date(lastExportAt).getTime()) / 86_400_000)
  return `上次備份是 ${days} 天前，之後有新資料，建議再下載一份。`
}

export function autoBackupWarningText(status: Pick<BackupStatus, 'autoBackupHealth' | 'autoBackupDaysWithoutSuccess'>): string {
  if (status.autoBackupHealth !== 'stale' && status.autoBackupHealth !== 'failing') {
    return ''
  }
  const days = status.autoBackupDaysWithoutSuccess
  const lead = days !== null && days > 0 ? `自動備份已經 ${days} 天沒有成功` : '自動備份最近一次失敗'
  return `${lead}，請檢查排程或先手動下載備份`
}
