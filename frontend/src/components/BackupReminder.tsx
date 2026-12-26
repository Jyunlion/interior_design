import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { api } from '../api/client.ts'
import { autoBackupWarningText, backupReminderText, latestBackupAt } from '../lib/backup.ts'
import { fullExportUrl } from '../api/exportUrls.ts'

type Props = { onShown?: (shown: boolean) => void }

function BackupReminder({ onShown }: Props) {
  const [reminder, setReminder] = useState('')
  const [autoWarning, setAutoWarning] = useState('')
  const shown = Boolean(reminder || autoWarning)

  useEffect(() => onShown?.(shown), [shown, onShown])

  useEffect(() => {
    api
      .backupStatus()
      .then((status) => {
        setReminder(status.due ? backupReminderText(latestBackupAt(status), new Date()) : '')
        setAutoWarning(autoBackupWarningText(status))
      })
      .catch(() => {
        setReminder('')
        setAutoWarning('')
      })
  }, [])

  return (
    <>
      {autoWarning && (
        <div className="notice notice--warning notice--action" role="status">
          <span>{autoWarning}</span>
          <Link className="button button--secondary button--small" to="/studio/backup">
            看備份
          </Link>
        </div>
      )}
      {reminder && (
        <div className="notice notice--action" role="status">
          <span>{reminder}</span>
          <a className="button button--secondary button--small" href={fullExportUrl} download onClick={() => setReminder('')}>
            下載備份
          </a>
        </div>
      )}
    </>
  )
}

export default BackupReminder
