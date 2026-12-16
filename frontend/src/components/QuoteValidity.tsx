import { useState } from 'react'
import { api, errorMessage } from '../api/client.ts'
import type { Quote } from '../api/types.ts'
import type { MessageCase } from '../lib/clientMessages.ts'
import { quoteNeedsReminder, quoteReminderMessage, remindedOnText } from '../lib/clientReminders.ts'
import { todayInTaipei } from '../lib/format.ts'
import { extendedValidUntil, formatValidUntil, maxQuoteValidDaysAway } from '../lib/quoteValidity.ts'
import { addDays } from '../lib/schedule.ts'
import { lineShareUrl, shareUrl } from '../lib/share.ts'

type Props = {
  quote: Quote
  caseData: MessageCase
  onUpdated: (quote: Quote) => void
  onReminded: (quote: Quote) => void
  onError: (message: string) => void
}

function QuoteValidity({ quote, caseData, onUpdated, onReminded, onError }: Props) {
  const today = todayInTaipei()
  const [picking, setPicking] = useState(false)
  const [picked, setPicked] = useState(quote.validUntil || extendedValidUntil('', today))
  const [saving, setSaving] = useState(false)

  async function save(validUntil: string) {
    setSaving(true)
    try {
      onUpdated(await api.setQuoteValidUntil(quote.id, validUntil))
      setPicking(false)
    } catch (failure) {
      onError(errorMessage(failure))
    } finally {
      setSaving(false)
    }
  }

  async function recordReminder() {
    try {
      onReminded(await api.recordQuoteReminder(quote.id))
    } catch (failure) {
      onError(errorMessage(failure))
    }
  }

  const extended = extendedValidUntil(quote.validUntil, today)
  const remind = quoteNeedsReminder(quote, today)

  return (
    <section className={`quote-validity notice${quote.expired ? ' notice--warning' : ''}`} aria-label="報價有效期限">
      <p className="quote-validity__line">
        {quote.validUntil ? <span>報價有效至 {formatValidUntil(quote.validUntil)}</span> : <span>未設有效期限，業主隨時可以簽</span>}
        {quote.expired && <span className="badge badge--overdue">已過期</span>}
      </p>
      {quote.expired && <p className="hint">業主現在不能簽這份報價。確認價格沒變後延長期限，原本的連結就能再簽；想讓業主直接簽，先延長再傳提醒。</p>}
      <div className="button-row">
        {remind && (
          <a
            className="button button--line button--small"
            href={lineShareUrl(quoteReminderMessage(caseData, quote, shareUrl(quote.shareToken)))}
            target="_blank"
            rel="noreferrer"
            onClick={() => void recordReminder()}
          >
            LINE 提醒業主
          </a>
        )}
        <button
          type="button"
          className={`button button--small ${quote.expired ? 'button--primary' : 'button--secondary'}`}
          disabled={saving}
          onClick={() => void save(extended)}
        >
          {quote.validUntil ? '延長 30 天' : '設為 30 天'}
        </button>
        <button type="button" className="button button--secondary button--small" disabled={saving} onClick={() => setPicking(!picking)}>
          選日期
        </button>
      </div>
      {remind && quote.lastRemindedAt && <p className="muted">{remindedOnText(quote.lastRemindedAt, quote.remindCount)}</p>}
      {picking && (
        <div className="quote-validity__pick">
          <input
            className="input"
            type="date"
            aria-label="報價有效至"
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

export default QuoteValidity
