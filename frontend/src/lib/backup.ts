export function backupReminderText(lastExportAt: string | null, now: Date): string {
  if (!lastExportAt) {
    return '資料還沒備份過，建議下載一份存到自己的雲端硬碟。'
  }
  const days = Math.floor((now.getTime() - new Date(lastExportAt).getTime()) / 86_400_000)
  return `上次備份是 ${days} 天前，之後有新資料，建議再下載一份。`
}
