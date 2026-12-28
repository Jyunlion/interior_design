import { useRef, useState } from 'react'
import { expiryNeedsReminder, remindedOnText } from '../lib/clientReminders.ts'
import { todayInTaipei } from '../lib/format.ts'
import { extendedValidUntil, formatValidUntil, maxQuoteValidDaysAway } from '../lib/quoteValidity.ts'
import type { Needed } from '../lib/useLoaded.ts'
import { useUnsavedEdit } from '../lib/unsavedEdits.ts'
import LineShareLink from './LineShareLink.tsx'
import { errorMessage } from '../api/request.ts'
import { addDays } from '../lib/dateText.ts'

type Props = {
  name: string
  document: { validUntil: string; expired: boolean; lastRemindedAt?: string | null; remindCount?: number }
  expiredHint: string
  reminderMessage: string
  needs?: Needed[]
  onSave: (validUntil: string) => Promise<void>
  onRemind: () => Promise<void>
  onError: (message: string) => void
}

function DocumentValidity({ name, document, expiredHint, reminderMessage, needs, onSave, onRemind, onError }: Props) {
  const { validUntil, expired } = document
  const today = todayInTaipei()
  const [picking, setPicking] = useState(false)
  const [picked, setPicked] = useState(validUntil || extendedValidUntil('', today))
  const [saving, setSaving] = useState(false)
  const panel = useRef<HTMLDivElement>(null)
  const [extendedNow, setExtendedNow] = useState(false)

  async function save(date: string): Promise<boolean> {
    setSaving(true)
    try {
      await onSave(date)
      setPicking(false)
      setExtendedNow(expired || extendedNow)
      return true
    } catch (failure) {
      onError(errorMessage(failure))
      return false
    } finally {
      setSaving(false)
    }
  }

  useUnsavedEdit({ dirty: picking && picked !== '' && picked !== validUntil, what: `${name}的有效期限`, save: () => save(picked), element: panel })

  async function recordReminder() {
    try {
      await onRemind()
    } catch (failure) {
      onError(errorMessage(failure))
    }
  }

  const remind = extendedNow || expiryNeedsReminder(document, today)
  const reminder = remind && (
    <LineShareLink className={`button button--small ${expired ? 'button--secondary' : 'button--line'}`} message={reminderMessage} needs={needs} onShared={() => void recordReminder()}>
      LINE 提醒業主
    </LineShareLink>
  )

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
      {extendedNow && !expired && (
        <p className="hint" role="status">
          期限已延長，原本的連結又能簽了，傳 LINE 讓業主知道。
        </p>
      )}
      <div className="button-row">
        {!expired && reminder}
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
        {expired && reminder}
      </div>
      {remind && document.lastRemindedAt && <p className="muted">{remindedOnText(document.lastRemindedAt, document.remindCount)}</p>}
      {picking && (
        <div ref={panel} className="quote-validity__pick">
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
