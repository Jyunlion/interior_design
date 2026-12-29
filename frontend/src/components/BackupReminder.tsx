import { useState } from 'react'
import type { BackupStatus } from '../api/types.ts'
import { backupReminderText, latestBackupAt } from '../lib/backup.ts'
import { fullExportUrl } from '../api/exportUrls.ts'

function BackupReminder({ status }: { status: BackupStatus | null }) {
  const [now] = useState(() => new Date())
  const [taken, setTaken] = useState(false)
  if (!status?.due || taken) {
    return null
  }
  return (
    <div className="notice notice--action" role="status">
      <span>{backupReminderText(latestBackupAt(status), now)}</span>
      <a className="button button--secondary button--small" href={fullExportUrl} download onClick={() => setTaken(true)}>
        下載備份
      </a>
    </div>
  )
}

export default BackupReminder
