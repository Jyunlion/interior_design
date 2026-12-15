import { remindedOnText } from '../lib/clientReminders.ts'
import { lineShareUrl } from '../lib/share.ts'

type Props = {
  label: string
  waiting: string
  message: string
  lastRemindedAt?: string | null
  remindCount?: number
  onRemind: () => void
}

function ClientWaitReminder({ label, waiting, message, lastRemindedAt, remindCount, onRemind }: Props) {
  return (
    <section className="notice notice--warning stack" aria-label={label}>
      <p>{waiting}</p>
      <div className="button-row">
        <a className="button button--line button--small" href={lineShareUrl(message)} target="_blank" rel="noreferrer" onClick={onRemind}>
          LINE 提醒業主
        </a>
      </div>
      {lastRemindedAt && <p className="muted">{remindedOnText(lastRemindedAt, remindCount)}</p>}
    </section>
  )
}

export default ClientWaitReminder
