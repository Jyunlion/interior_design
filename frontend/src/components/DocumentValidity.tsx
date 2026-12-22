import { useState } from 'react'
import { errorMessage } from '../api/client.ts'
import { expiryNeedsReminder, remindedOnText } from '../lib/clientReminders.ts'
import { todayInTaipei } from '../lib/format.ts'
import { extendedValidUntil, formatValidUntil, maxQuoteValidDaysAway } from '../lib/quoteValidity.ts'
import { addDays } from '../lib/schedule.ts'
import { lineShareUrl } from '../lib/share.ts'

type Props = {
  name: string
  document: { validUntil: string; expired: boolean; lastRemindedAt?: string | null; remindCount?: number }
  expiredHint: string
  reminderMessage: string
  onSave: (validUntil: string) => Promise<void>
  onRemind: () => Promise<void>
  onError: (message: string) => void
}

function DocumentValidity({ name, document, expiredHint, reminderMessage, onSave, onRemind, onError }: Props) {
  const { validUntil, expired } = document
  const today = todayInTaipei()
  const [picking, setPicking] = useState(false)
  const [picked, setPicked] = useState(validUntil || extendedValidUntil('', today))
  const [saving, setSaving] = useState(false)

  async function save(date: string) {
    setSaving(true)
    try {
      await onSave(date)
      setPicking(false)
    } catch (failure) {
      onError(errorMessage(failure))
    } finally {
      setSaving(false)
    }
  }

  async function recordReminder() {
    try {
      await onRemind()
    } catch (failure) {
      onError(errorMessage(failure))
    }
  }

  const remind = expiryNeedsReminder(document, today)

  return (
    <section className={`quote-validity notice${expired ? ' notice--warning' : ''}`} aria-label={`${name}有效期限`}>
      <p className="quote-validity__line">
        {validUntil ? (
          <span>
            {name}有效至 {formatValidUntil(validUntil)}
          </span>
        ) : (
          <span>未設有效期限，業主隨時可以簽</span>
        )}
        {expired && <span className="badge badge--overdue">已過期</span>}
      </p>
      {expired && <p className="hint">{expiredHint}</p>}
      <div className="button-row">
        {remind && (
          <a className="button button--line button--small" href={lineShareUrl(reminderMessage)} target="_blank" rel="noreferrer" onClick={() => void recordReminder()}>
            LINE 提醒業主
          </a>
        )}
        <button
          type="button"
          className={`button button--small ${expired ? 'button--primary' : 'button--secondary'}`}
          disabled={saving}
          onClick={() => void save(extendedValidUntil(validUntil, today))}
        >
          {validUntil ? '延長 30 天' : '設為 30 天'}
        </button>
        <button type="button" className="button button--secondary button--small" disabled={saving} onClick={() => setPicking(!picking)}>
          選日期
        </button>
      </div>
      {remind && document.lastRemindedAt && <p className="muted">{remindedOnText(document.lastRemindedAt, document.remindCount)}</p>}
      {picking && (
        <div className="quote-validity__pick">
          <input
            className="input"
            type="date"
            aria-label={`${name}有效至`}
            min={today}
            max={addDays(today, maxQuoteValidDaysAway)}
            value={picked}
            onChange={(event) => setPicked(event.target.value)}
          />
          <button type="button" className="button button--primary button--small" disabled={saving || !picked} onClick={() => void save(picked)}>
            改成這天
          </button>
        </div>
      )}
    </section>
  )
}

export default DocumentValidity
