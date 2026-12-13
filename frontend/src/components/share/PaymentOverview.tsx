import type { ShareMoney, ShareMoneyChange, ShareMoneyExpected, ShareMoneyLine, ShareMoneySection } from '../../api/types.ts'
import { formatMoney, todayInTaipei } from '../../lib/format.ts'
import { dismissedReportBrief, remainingAfterReports, transferPendingText, transferReportedLabel } from '../../lib/payments.ts'
import Money from '../Money.tsx'

function monthDay(isoDate: string): string {
  const [, month, day] = isoDate.split('-').map(Number)
  return `${month}/${day}`
}

function fullDate(isoDate: string): string {
  const [year, month, day] = isoDate.split('-').map(Number)
  return `${year}/${month}/${day}`
}

function monthPart(day: number): string {
  if (day <= 10) {
    return '上旬'
  }
  return day <= 20 ? '中旬' : '下旬'
}

function expectedLabel(expected: ShareMoneyExpected | undefined, today: string): string {
  if (!expected) {
    return ''
  }
  if (expected.soon) {
    return '近期請款'
  }
  if (expected.after === 'trade_start') {
    return `${expected.trade ?? ''}進場後請款`
  }
  if (expected.after === 'trade_done') {
    return `${expected.trade ?? ''}完工後請款`
  }
  if (expected.after === 'accepted') {
    return '驗收後請款'
  }
  if (!expected.on) {
    return ''
  }
  const [year, month, day] = expected.on.split('-').map(Number)
  const [thisYear, thisMonth] = today.split('-').map(Number)
  const needsYear = year !== thisYear && month >= thisMonth
  return `預計${needsYear ? ` ${year} 年` : ''} ${month} 月${monthPart(day)}請款`
}

const maxListedChanges = 3

function changeDirection(amount: number): string {
  return `${amount > 0 ? '加' : '減'} ${formatMoney(Math.abs(amount))}`
}

function changeOrderNotes(changes: ShareMoneyChange[] | undefined): string[] {
  if (!changes || changes.length === 0) {
    return []
  }
  if (changes.length <= maxListedChanges) {
    return changes.map((change) => `含變更單 #${change.number} ${changeDirection(change.amount)}`)
  }
  const total = changes.reduce((sum, change) => sum + change.amount, 0)
  const numbers = changes.map((change) => `#${change.number}`).join('、')
  return [total === 0 ? `含變更單 ${numbers}，追加減相抵` : `含變更單 ${numbers} 合計${changeDirection(total)}`]
}

function linkHint(line: ShareMoneyLine): string {
  return line.status === 'paid' ? '查看收據' : '查看請款單與匯款資訊'
}

type LineState = { badge: string; label: string; detail: string }

function retentionDetail(line: ShareMoneyLine): string {
  if (line.retentionDue) {
    return '保固期滿，待設計師請款'
  }
  if (line.retentionDueOn) {
    return `保固期滿 ${fullDate(line.retentionDueOn)} 後請款`
  }
  return '完工驗收後起算保固期'
}

function partialDetail(line: ShareMoneyLine): string {
  const paid = line.paidAmount ?? 0
  return `已付 ${formatMoney(paid)}・尚待付款 ${formatMoney(Math.max(line.amount - paid, 0))}・付款期限 ${monthDay(line.dueOn ?? '')}`
}

function outstanding(line: ShareMoneyLine): number {
  return Math.max(line.amount - (line.paidAmount ?? 0), 0)
}

function stillDue(line: ShareMoneyLine): number {
  return remainingAfterReports(outstanding(line), line.reportedAmount, line.transferReported)
}

function transferReportedDetail(line: ShareMoneyLine): string {
  const pending = transferPendingText(line.reportedAmount)
  const remaining = stillDue(line)
  return remaining > 0 ? `${pending}・尚差 ${formatMoney(remaining)}・付款期限 ${monthDay(line.dueOn ?? '')}` : pending
}

function fullyReported(line: ShareMoneyLine): boolean {
  return Boolean(line.transferReported) && line.status !== 'paid' && stillDue(line) <= 0
}

function reportedAmountDetail(line: ShareMoneyLine): string {
  return line.reportedAmount ? `回報金額 ${formatMoney(line.reportedAmount)}` : ''
}

function lineState(line: ShareMoneyLine, today: string): LineState {
  if (fullyReported(line)) {
    return { badge: 'received', label: transferReportedLabel, detail: reportedAmountDetail(line) }
  }
  const state = baseLineState(line, today)
  return line.transferReported && line.status !== 'paid' ? { ...state, detail: transferReportedDetail(line) } : state
}

function baseLineState(line: ShareMoneyLine, today: string): LineState {
  switch (line.status) {
    case 'paid': {
      const parts = []
      if (line.paidAmount !== undefined && line.paidAmount !== line.amount) {
        parts.push(`實收 ${formatMoney(line.paidAmount)}`)
      }
      if (line.waivedAmount) {
        parts.push(`設計師折讓 ${formatMoney(line.waivedAmount)}`)
      }
      if (line.receiptNo) {
        parts.push(`收據 ${line.receiptNo}`)
      }
      return { badge: 'paid', label: `已付 ${monthDay(line.paidOn ?? '')}`, detail: parts.join('・') }
    }
    case 'partial':
      return { badge: 'partial', label: '已付部分', detail: partialDetail(line) }
    case 'overdue':
      return { badge: 'overdue', label: '已逾期', detail: line.paidAmount ? partialDetail(line) : `付款期限 ${monthDay(line.dueOn ?? '')}` }
    case 'requested':
      return { badge: 'requested', label: '待付款', detail: `付款期限 ${monthDay(line.dueOn ?? '')}` }
    default:
      return line.retention ? { badge: 'pending', label: '保留款', detail: retentionDetail(line) } : { badge: 'pending', label: '未請款', detail: expectedLabel(line.expected, today) }
  }
}

function LineBody({ line, today }: { line: ShareMoneyLine; today: string }) {
  const state = lineState(line, today)
  return (
    <>
      <span className="group__main">
        <span className="group__title">{line.name}</span>
        <span className="money-card__status">
          <span className={`badge badge--${state.badge}`}>{state.label}</span>
          {state.detail && <span className={line.status === 'overdue' && !line.transferReported ? 'text-danger' : 'muted'}>{state.detail}</span>}
        </span>
        {changeOrderNotes(line.changeOrders).map((note) => (
          <span key={note} className="muted">
            {note}
          </span>
        ))}
        {line.token && <span className="muted">{linkHint(line)}</span>}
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

function MoneyLines({ lines, today }: { lines: ShareMoneyLine[]; today: string }) {
  return (
    <ul className="group">
      {lines.map((line, index) => (
        <li key={`${line.name}-${index}`}>
          {line.token ? (
            <a className="group__link" href={`/s/${line.token}`}>
              <LineBody line={line} today={today} />
            </a>
          ) : (
            <div className="group__link">
              <LineBody line={line} today={today} />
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

const billedStatuses = new Set(['requested', 'partial', 'overdue'])

function dueLineDetail(line: ShareMoneyLine): string {
  if (fullyReported(line)) {
    return transferReportedLabel
  }
  return line.transferReported ? transferReportedDetail(line) : `付款期限 ${monthDay(line.dueOn ?? '')}`
}

function DueLine({ line }: { line: ShareMoneyLine }) {
  const shown = stillDue(line) || outstanding(line)
  const body = (
    <>
      <span className="group__main">
        <span className="group__title">{line.name}</span>
        <span className={line.status === 'overdue' && !line.transferReported ? 'text-danger' : 'muted'}>{dueLineDetail(line)}</span>
        {line.dismissedReport && <span className="text-warning">{dismissedReportBrief(line.dismissedReport)}{line.token && '，可打開重新回報'}</span>}
        {line.token && <span className="muted">查看請款單與匯款資訊</span>}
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
  return <li>{line.token ? <a className="group__link" href={`/s/${line.token}`}>{body}</a> : <div className="group__link">{body}</div>}</li>
}

function DueNow({ money, listedTokens }: { money: ShareMoney; listedTokens: ReadonlySet<string> }) {
  const billed = [...money.construction.lines, ...money.designFees.lines, ...money.advances.lines].filter((line) => billedStatuses.has(line.status))
  const due = billed.filter((line) => stillDue(line) > 0)
  const unlisted = billed.filter((line) => !line.token || !listedTokens.has(line.token))
  const total = due.reduce((sum, line) => sum + stillDue(line), 0)
  const firstDue = due.map((line) => line.dueOn ?? '').filter(Boolean).sort()[0]
  return (
    <section className="money-due stack" aria-labelledby="money-due-title">
      <h3 id="money-due-title">這次要付</h3>
      {due.length > 0 ? (
        <>
          <p className="money-due__amount">
            <Money amount={total} />
          </p>
          {firstDue && <p className="money-due__deadline">請在 {fullDate(firstDue)} 前付款</p>}
        </>
      ) : (
        <p className="money-due__none">目前沒有待付款</p>
      )}
      {unlisted.length > 0 && (
        <ul className="group">
          {unlisted.map((line, index) => (
            <DueLine key={`${line.name}-${index}`} line={line} />
          ))}
        </ul>
      )}
    </section>
  )
}

function Construction({ money, today }: { money: ShareMoney; today: string }) {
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
      {money.retentionHeld > 0 && (
        <p className="hint">
          保留款 <Money amount={money.retentionHeld} /> 保固期滿後才需支付，未計入尚未付。
        </p>
      )}
      {section.lines.length > 0 && <MoneyLines lines={section.lines} today={today} />}
    </section>
  )
}

function OtherSection({ id, title, section, note, today }: { id: string; title: string; section: ShareMoneySection; note: string; today: string }) {
  if (section.lines.length === 0) {
    return null
  }
  return (
    <section className="stack money-card__section" aria-labelledby={id}>
      <h3 id={id}>{title}</h3>
      <p className="hint">{note}</p>
      <Totals section={section} totalLabel="總額" />
      <MoneyLines lines={section.lines} today={today} />
    </section>
  )
}

const noTokens: ReadonlySet<string> = new Set()

type PaymentOverviewProps = { money: ShareMoney; today?: string; listedTokens?: ReadonlySet<string> }

function PaymentOverview({ money, today = todayInTaipei(), listedTokens = noTokens }: PaymentOverviewProps) {
  const hasLines = money.construction.lines.length + money.designFees.lines.length + money.advances.lines.length > 0
  if (!hasLines && !money.contractReady) {
    return null
  }
  return (
    <section className="card stack money-card" aria-labelledby="money-card-title">
      <h2 id="money-card-title">款項</h2>
      <DueNow money={money} listedTokens={listedTokens} />
      <Construction money={money} today={today} />
      <OtherSection id="money-design" title="設計費" section={money.designFees} note="另計，不含在工程款內。" today={today} />
      <OtherSection id="money-advances" title="代墊款" section={money.advances} note="設計師代您先付的費用，明細請看各請款單。" today={today} />
      <p className="hint">金額以設計師開立的請款單與收據為準，有疑問請直接詢問設計師。</p>
    </section>
  )
}

export default PaymentOverview
