import { useEffect, useState } from 'react'
import { api, fullExportUrl } from '../api/client.ts'
import { backupReminderText, latestBackupAt } from '../lib/backup.ts'

function BackupReminder() {
  const [reminder, setReminder] = useState('')

  useEffect(() => {
    api
      .backupStatus()
      .then((status) => setReminder(status.due ? backupReminderText(latestBackupAt(status), new Date()) : ''))
      .catch(() => setReminder(''))
  }, [])

  if (!reminder) {
    return null
  }
  return (
    <div className="notice notice--warning notice--action" role="status">
      <span>{reminder}</span>
      <a className="button button--secondary button--small" href={fullExportUrl} download onClick={() => setReminder('')}>
        下載備份
      </a>
    </div>
  )
}

export default BackupReminder
