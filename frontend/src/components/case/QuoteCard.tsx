import type { ReactNode } from 'react'
import { Link } from 'react-router'
import type { Case, LinkState, Quote } from '../../api/types.ts'
import { daysWaitingSince, remindedOnText } from '../../lib/clientReminders.ts'
import { monthDay } from '../../lib/dateText.ts'
import { formatNearDateTime } from '../../lib/format.ts'
import { openedLabel, sendPhase } from '../../lib/linkOpens.ts'
import { quotePath } from '../../lib/quoteLinks.ts'
import { longWaitDays } from '../../lib/waitingSince.ts'
import Money from '../Money.tsx'
import StatusBadge from '../StatusBadge.tsx'
import '../../styles/quote-change.css'

type Props = { quote: Quote; caseData: Case; replacedVersion: number; signedVersion: number; totalAbove: boolean; blocked: boolean; link: LinkState | undefined; today: string; children?: ReactNode }

function SentFacts({ quote, blocked, link, today }: Pick<Props, 'quote' | 'blocked' | 'link' | 'today'>) {
  const phase = sendPhase(link)
  const days = quote.sentAt ? Math.max(0, daysWaitingSince(quote.sentAt, today)) : 0
  return (
    <>
      <span className="quote-card__line">
        {quote.sentAt && phase !== 'unsent' && (days > 0 || phase === 'unknown') && <span className={days >= longWaitDays ? 'text-warning' : undefined}>{days > 0 ? `傳出 ${days} 天` : '今天傳出'}</span>}
        {phase !== 'unsent' && <span>{openedLabel(link)}</span>}
      </span>
      {blocked && <span className="text-warning">設計費折抵變了，要先更新報價，業主才能簽</span>}
      {quote.validUntil && (
        <span className={quote.expired ? 'text-danger' : undefined}>{quote.expired ? `${monthDay(quote.validUntil)} 過期，業主現在不能簽` : `有效至 ${monthDay(quote.validUntil)}`}</span>
      )}
      {quote.lastRemindedAt && <span>{remindedOnText(quote.lastRemindedAt, quote.remindCount)}</span>}
    </>
  )
}

function QuoteCard({ quote, caseData, replacedVersion, signedVersion, totalAbove, blocked, link, today, children }: Props) {
  return (
    <article className="quote-card">
      <div className="quote-card__head">
        <h2>
          <Link className="quote-card__link" to={quotePath(quote.id, caseData.id)}>
            第 {quote.version} 版報價
          </Link>
        </h2>
        {quote.status === 'sent' && sendPhase(link) === 'unsent' ? <StatusBadge status="draft" label="還沒傳給業主" /> : <StatusBadge status={quote.status} />}
        {quote.expired && <span className="badge badge--overdue">已過期</span>}
        <span className="chevron" aria-hidden="true">
          ›
        </span>
      </div>
      {!totalAbove && <Money className="quote-card__total" amount={quote.total} />}
      <div className="quote-card__facts">
        {quote.status === 'draft' && replacedVersion > 0 && <span className="text-warning">業主手上還是第 {replacedVersion} 版，現在不能簽</span>}
        {signedVersion > 0 && <span>第 {signedVersion} 版已簽名，照樣有效</span>}
        {quote.status === 'sent' && <SentFacts quote={quote} blocked={blocked} link={link} today={today} />}
        {quote.confirmedBy && (
          <span>
            {quote.confirmedBy} 於 {formatNearDateTime(quote.confirmedAt)} 確認
          </span>
        )}
        {children && <div className="quote-card__foot">{children}</div>}
      </div>
    </article>
  )
}

export default QuoteCard
