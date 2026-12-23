import { remindedOnText } from '../lib/clientReminders.ts'
import LineShareLink from './LineShareLink.tsx'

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
        <LineShareLink className="button button--line button--small" message={message} onShared={onRemind}>
          LINE 提醒業主
        </LineShareLink>
      </div>
      {lastRemindedAt && <p className="muted">{remindedOnText(lastRemindedAt, remindCount)}</p>}
    </section>
  )
}

export default ClientWaitReminder
