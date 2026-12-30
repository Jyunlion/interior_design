import { createContext, useContext } from 'react'
import type { ShareMoney, ShareMoneyLine, ShareMoneySection } from '../../api/types.ts'
import { fullDate } from '../../lib/dateText.ts'
import { formatMoney, todayInTaipei, wholeAmounts } from '../../lib/format.ts'
import { dueNow, moneyCardId } from '../../lib/dueNow.ts'
import { agreedBreakdowns, agreedLine, deadlineText, estimateNote, fullyReported, hasEstimate, lineState, nextToBill, outstanding, stillDue, transferReportedDetail } from '../../lib/moneyLineState.ts'
import { refundedLine } from '../../lib/refundLines.ts'
import Money from '../Money.tsx'
import DocumentLink from './DocumentLink.tsx'
import ShareFold from './ShareFold.tsx'
import { installmentLabel } from '../../lib/installments.ts'
import { dismissedReportBrief, transferPendingText, changeOrderNotes } from '../../lib/paymentText.ts'

function reportedPending(lines: ShareMoneyLine[]): number {
  return lines.filter(fullyReported).reduce((sum, line) => sum + (line.reportedAmount || outstanding(line)), 0)
}

const BillHint = createContext('')

function linkHint(line: ShareMoneyLine, billHint: string): string {
  return line.status === 'paid' ? '查看收據' : billHint
}

function LineBody({ line, today, share, next }: { line: ShareMoneyLine; today: string; share?: string; next: boolean }) {
  const state = lineState(line, today)
  const billHint = useContext(BillHint)
  return (
    <>
      <span className="group__main">
        <span className="group__title">
          {line.name}
          {next && <span className="badge badge--requested installments__this">下一期</span>}
        </span>
        <span className="money-card__status">
          <span className={`badge badge--${state.badge}`}>{state.label}</span>
          {state.detail && <span className={line.status === 'pending' ? 'muted money-card__wait' : 'muted'}>{wholeAmounts(state.detail)}</span>}
        </span>
        {share && <span className="muted">{share}</span>}
        {changeOrderNotes(line.changeOrders).map((note) => (
          <span key={note} className="muted">
            {wholeAmounts(note)}
          </span>
        ))}
        {line.token && <span className="muted">{linkHint(line, billHint)}</span>}
      </span>
      <span className="group__aside">
        <Money amount={line.amount} />
        {line.token && (
          <span className="chevron" aria-hidden="true">
            ›
          </span>
        )}
      </span>
    </>
  )
}

function MoneyLines({ lines, today, shares, next }: { lines: ShareMoneyLine[]; today: string; shares?: string[]; next?: ShareMoneyLine }) {
  return (
    <ul className="group">
      {lines.map((line, index) => (
        <li key={`${line.name}-${index}`} className={line === next ? 'installments__current' : undefined}>
          {line.token ? (
            <DocumentLink className="group__link" token={line.token}>
              <LineBody line={line} today={today} share={shares?.[index]} next={line === next} />
            </DocumentLink>
          ) : (
            <div className="group__link">
              <LineBody line={line} today={today} share={shares?.[index]} next={line === next} />
            </div>
          )}
        </li>
      ))}
    </ul>
  )
}

function Totals({ section, totalLabel }: { section: ShareMoneySection; totalLabel: string }) {
  return (
    <dl className="money-card__totals">
      <div>
        <dt>{totalLabel}</dt>
        <dd>
          <Money amount={section.total} />
        </dd>
      </div>
      <div>
        <dt>已付</dt>
        <dd>
          <Money amount={section.paid} />
        </dd>
      </div>
      <div>
        <dt>尚未付</dt>
        <dd>
          <Money amount={section.remaining} />
        </dd>
      </div>
    </dl>
  )
}

function dueLineDetail(line: ShareMoneyLine): string {
  if (fullyReported(line)) {
    return wholeAmounts(transferPendingText(line.reportedAmount || outstanding(line)))
  }
  return line.transferReported ? wholeAmounts(transferReportedDetail(line)) : deadlineText(line)
}

function DueLine({ line }: { line: ShareMoneyLine }) {
  const billHint = useContext(BillHint)
  const shown = stillDue(line) || outstanding(line)
  const body = (
    <>
      <span className="group__main">
        <span className="group__title">{installmentLabel(line)}</span>
        <span className="muted">{dueLineDetail(line)}</span>
        {line.dismissedReport && <span className="text-warning">{wholeAmounts(dismissedReportBrief(line.dismissedReport))}{line.token && '，可打開重新回報'}</span>}
        {line.token && <span className="muted">{billHint}</span>}
      </span>
      <span className="group__aside">
        <Money amount={shown} />
        {line.token && (
          <span className="chevron" aria-hidden="true">
            ›
          </span>
        )}
      </span>
    </>
  )
  return <li>{line.token ? <DocumentLink className="group__link" token={line.token}>{body}</DocumentLink> : <div className="group__link">{body}</div>}</li>
}

function singleDeadline(line: ShareMoneyLine, dueOn: string): string {
  return line.status === 'overdue' ? `付款期限是 ${fullDate(dueOn)}，方便時再麻煩您安排` : `請在 ${fullDate(dueOn)} 前付款`
}

function byDeadline(a: ShareMoneyLine, b: ShareMoneyLine): number {
  return (a.dueOn || '9999-12-31').localeCompare(b.dueOn || '9999-12-31')
}

function DueNow({ money, listedTokens }: { money: ShareMoney; listedTokens: ReadonlySet<string> }) {
  const { billed, due, total, firstDue } = dueNow(money)
  const split = due.length > 1
  const listed = split ? [...billed].sort(byDeadline) : billed.filter((line) => !line.token || !listedTokens.has(line.token))
  const reported = reportedPending(billed)
  return (
    <section className="money-due stack" aria-labelledby="money-due-title">
      <h3 id="money-due-title">這次要付</h3>
      {due.length > 0 ? (
        <>
          {split && <p className="money-due__count muted">共 {due.length} 筆，合計</p>}
          <p className="money-due__amount">
            <Money amount={total} />
          </p>
          {!split && firstDue && <p className="money-due__deadline">{singleDeadline(due[0], firstDue)}{due[0].dueChangedFrom && `，原訂 ${fullDate(due[0].dueChangedFrom)}`}</p>}
        </>
      ) : (
        <p className="money-due__none">{reported > 0 ? wholeAmounts(transferPendingText(reported)) : '目前沒有待付款'}</p>
      )}
      {listed.length > 0 && (
        <ul className="group">
          {listed.map((line, index) => (
            <DueLine key={`${line.name}-${index}`} line={line} />
          ))}
        </ul>
      )}
    </section>
  )
}

function Construction({ money, today, next }: { money: ShareMoney; today: string; next?: ShareMoneyLine }) {
  const section = money.construction
  if (section.lines.length === 0 && !money.contractReady) {
    return null
  }
  return (
    <section className="stack money-card__section" aria-labelledby="money-construction">
      <h3 id="money-construction">工程款</h3>
      {money.contractReady ? (
        <Totals section={section} totalLabel="合約總額（含追加減）" />
      ) : (
        <p className="hint">報價確認後顯示合約總額與尚未付的金額。</p>
      )}
      {(money.designCredit ?? 0) > 0 && (
        <p className="hint">
          合約總額已折抵設計費 <Money amount={money.designCredit ?? 0} />
          {money.construction.lines.length > 0 && '，各期不會再扣一次'}。
        </p>
      )}
      {money.contractReady && (money.refunds ?? []).length > 0 && (
        <>
          {(money.refunds ?? []).map((refund, index) => (
            <p key={`${refund.refundedOn}-${index}`} className="hint">
              {wholeAmounts(refundedLine(refund))}
            </p>
          ))}
          <p className="hint">已付已扣掉退還給您的金額。</p>
        </>
      )}
      {money.contractReady && reportedPending(section.lines) > 0 && <p className="hint">{`尚未付含${wholeAmounts(transferPendingText(reportedPending(section.lines)))}`}</p>}
      {money.retentionHeld > 0 && (
        <p className="hint">
          保留款 <Money amount={money.retentionHeld} /> 保固期滿後才需支付，未計入尚未付。
        </p>
      )}
      {hasEstimate(section.lines) && <p className="hint">{estimateNote}</p>}
      {section.lines.length > 0 && <MoneyLines lines={section.lines} today={today} next={next} shares={agreedBreakdowns(section.lines.map(agreedLine))} />}
    </section>
  )
}

function OtherSection({ id, title, section, note, today, next }: { id: string; title: string; section: ShareMoneySection; note: string; today: string; next?: ShareMoneyLine }) {
  if (section.lines.length === 0) {
    return null
  }
  return (
    <section className="stack money-card__section" aria-labelledby={id}>
      <h3 id={id}>{title}</h3>
      <p className="hint">{wholeAmounts(note)}</p>
      <Totals section={section} totalLabel="總額" />
      {reportedPending(section.lines) > 0 && <p className="hint">{`尚未付含${wholeAmounts(transferPendingText(reportedPending(section.lines)))}`}</p>}
      <MoneyLines lines={section.lines} today={today} next={next} />
    </section>
  )
}

function reportedTotal(money: ShareMoney): number {
  return dueNow(money).billed.reduce((sum, line) => sum + outstanding(line) - stillDue(line), 0)
}

function paidUpText({ contractReady, paidTotal, retentionHeld }: ShareMoney): string {
  if (!contractReady || paidTotal <= 0) {
    return ''
  }
  return retentionHeld > 0 ? `已付清，保留款 ${formatMoney(retentionHeld)} 之後再付` : '已付清'
}

function moneySummary(money: ShareMoney): string {
  const others = money.designFees.remaining + money.advances.remaining
  const remaining = others + (money.contractReady ? money.construction.remaining : 0)
  if (remaining === 0) {
    return paidUpText(money)
  }
  const reported = reportedTotal(money)
  if (reported >= remaining) {
    return transferPendingText(reported)
  }
  if (reported > 0) {
    return `尚未付 ${formatMoney(remaining - reported)}，${transferPendingText(reported)}`
  }
  const included = [
    { name: '設計費', amount: money.designFees.remaining },
    { name: '代墊款', amount: money.advances.remaining },
  ].filter(({ amount }) => amount > 0 && amount < remaining)
  return [`尚未付 ${formatMoney(remaining)}`, ...included.map(({ name, amount }) => `含${name} ${formatMoney(amount)}`)].join('，')
}

const noTokens: ReadonlySet<string> = new Set()

type PaymentOverviewProps = { money: ShareMoney; today?: string; listedTokens?: ReadonlySet<string>; hasAccount?: boolean }

function PaymentOverview({ money, hasAccount = false, today = todayInTaipei(), listedTokens = noTokens }: PaymentOverviewProps) {
  const hasLines = money.construction.lines.length + money.designFees.lines.length + money.advances.lines.length > 0
  if (!hasLines && !money.contractReady) {
    return null
  }
  const next = nextToBill(money)
  return (
    <BillHint value={hasAccount ? '查看請款單與匯款資訊' : '查看請款單'}>
      <ShareFold id={moneyCardId} title="款項" meta={moneySummary(money)} className={dueNow(money).due.length > 0 ? 'money-card money-card--due' : 'money-card'}>
        <DueNow money={money} listedTokens={listedTokens} />
        <Construction money={money} today={today} next={next} />
        <OtherSection id="money-design" title="設計費" section={money.designFees} note="另計，不含在工程款內。" today={today} next={next} />
        <OtherSection id="money-advances" title="代墊款" section={money.advances} note="設計師代您先付的費用，明細請看各請款單。" today={today} />
        <p className="hint">金額以設計師開立的請款單與收據為準，有疑問請直接詢問設計師。</p>
      </ShareFold>
    </BillHint>
  )
}

export default PaymentOverview
