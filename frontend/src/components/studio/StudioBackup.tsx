import type { BackupStatus } from '../../api/types.ts'
import { autoBackupWarningText } from '../../lib/backup.ts'
import { formatShortDateTime } from '../../lib/format.ts'
import HelpFold from '../HelpFold.tsx'
import { fullExportUrl, latestAutoBackupUrl } from '../../api/exportUrls.ts'

type Props = { status: BackupStatus | null; onDownload: () => void }

function StudioBackup({ status, onDownload }: Props) {
  const warning = status ? autoBackupWarningText(status) : ''
  const failure = status?.lastAutoBackupFailure
  return (
    <section className="stack" aria-label="備份">
      <a className="button button--secondary button--block" href={fullExportUrl} download onClick={onDownload}>
        下載全部資料（JSON）
      </a>
      {status && <p className="muted">{status.lastExportAt ? `上次下載：${formatShortDateTime(status.lastExportAt)}` : '還沒下載過備份'}</p>}
      {status?.lastAutoBackupAt && (
        <>
          <p className="muted">最近自動備份：{formatShortDateTime(status.lastAutoBackupAt)}</p>
          <a className="button button--secondary button--block" href={latestAutoBackupUrl} download>
            下載最近的自動備份
          </a>
        </>
      )}
      {status && !status.lastAutoBackupAt && <p className="muted">還沒有自動備份</p>}
      {warning && (
        <p className="notice notice--warning" role="status">
          {warning}
        </p>
      )}
      {failure && (
        <p className="muted">
          最近一次自動備份失敗：{formatShortDateTime(failure.at)}，原因：{failure.error}
        </p>
      )}
      <p className="hint">不含照片。</p>
      <HelpFold topic="備份內容與保留時間">
        包含所有案件（含封存）的紀錄、項目庫、工作室資料與標誌、保養須知。自動備份保留 30 天，建議偶爾下載一份存到自己的雲端硬碟；太久沒備份或自動備份失敗時，首頁會提醒。
      </HelpFold>
    </section>
  )
}

export default StudioBackup
