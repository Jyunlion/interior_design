import { remindedOnText } from '../lib/clientReminders.ts'
import LineShareLink from './LineShareLink.tsx'
import '../styles/list-cards.css'

type Props = {
  label: string
  waiting: string
  message: string
  lastRemindedAt?: string | null
  remindCount?: number
  onRemind: () => void
  inRow?: boolean
  leads?: boolean
}

function ClientWaitReminder({ label, waiting, message, lastRemindedAt, remindCount, onRemind, inRow = false, leads = true }: Props) {
  const reminded = lastRemindedAt && <p className="muted">{remindedOnText(lastRemindedAt, remindCount)}</p>
  const line = (
    <LineShareLink className={`button ${leads ? 'button--line' : 'button--secondary'} button--small`} message={message} onShared={onRemind}>
      LINE 提醒業主
    </LineShareLink>
  )
  if (inRow) {
    return (
      <section className="wait-line" aria-label={label}>
        <div>
          <p className="text-warning">{waiting}</p>
          {reminded}
        </div>
        {line}
      </section>
    )
  }
  return (
    <section className="notice notice--warning stack" aria-label={label}>
      <p>{waiting}</p>
      <div className="button-row">{line}</div>
      {reminded}
    </section>
  )
}

export default ClientWaitReminder
