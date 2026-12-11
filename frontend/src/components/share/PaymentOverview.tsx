import type { ShareMoney, ShareMoneyLine, ShareMoneySection } from '../../api/types.ts'
import { formatMoney, runningTotals } from '../../lib/format.ts'
import Money from '../Money.tsx'
import TapeMeasure from '../TapeMeasure.tsx'

function monthDay(isoDate: string): string {
  const [, month, day] = isoDate.split('-').map(Number)
  return `${month}/${day}`
}

function fullDate(isoDate: string): string {
  const [year, month, day] = isoDate.split('-').map(Number)
  return `${year}/${month}/${day}`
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

const transferReportedDetail = '已回報匯款，等待設計師確認'

function lineState(line: ShareMoneyLine): LineState {
  const state = baseLineState(line)
  return line.transferReported && line.status !== 'paid' ? { ...state, detail: transferReportedDetail } : state
}

function baseLineState(line: ShareMoneyLine): LineState {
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
      return line.retention ? { badge: 'pending', label: '保留款', detail: retentionDetail(line) } : { badge: 'pending', label: '未請款', detail: '' }
  }
}

function LineBody({ line }: { line: ShareMoneyLine }) {
  const state = lineState(line)
  return (
    <>
      <span className="group__main">
        <span className="group__title">{line.name}</span>
        <span className="money-card__status">
          <span className={`badge badge--${state.badge}`}>{state.label}</span>
          {state.detail && <span className={line.status === 'overdue' && !line.transferReported ? 'text-danger' : 'muted'}>{state.detail}</span>}
        </span>
        {line.token && <span className="muted">查看請款單與匯款資訊</span>}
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

function MoneyLines({ lines }: { lines: ShareMoneyLine[] }) {
  return (
    <ul className="group">
      {lines.map((line, index) => (
        <li key={`${line.name}-${index}`}>
          {line.token ? (
            <a className="group__link" href={`/s/${line.token}`}>
              <LineBody line={line} />
            </a>
          ) : (
            <div className="group__link">
              <LineBody line={line} />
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
        <dt>還要付</dt>
        <dd>
          <Money amount={section.remaining} />
        </dd>
      </div>
    </dl>
  )
}

function Construction({ money }: { money: ShareMoney }) {
  const section = money.construction
  if (section.lines.length === 0 && !money.contractReady) {
    return null
  }
  return (
    <section className="stack money-card__section" aria-labelledby="money-construction">
      <h3 id="money-construction">工程款</h3>
      {money.contractReady ? (
        <>
          <Totals section={section} totalLabel="合約與追加減後總額" />
          <TapeMeasure
            total={section.total}
            filled={section.paid}
            label="已付"
            marks={runningTotals(section.lines.slice(0, -1).map((line) => line.amount))}
          />
        </>
      ) : (
        <p className="hint">報價確認後顯示合約總額與還要付的金額。</p>
      )}
      {money.retentionHeld > 0 && (
        <p className="hint">
          保留款 <Money amount={money.retentionHeld} /> 保固期滿後才需支付，未計入還要付。
        </p>
      )}
      {section.lines.length > 0 && <MoneyLines lines={section.lines} />}
    </section>
  )
}

function OtherSection({ id, title, section, note }: { id: string; title: string; section: ShareMoneySection; note: string }) {
  if (section.lines.length === 0) {
    return null
  }
  return (
    <section className="stack money-card__section" aria-labelledby={id}>
      <h3 id={id}>{title}</h3>
      <p className="hint">{note}</p>
      <Totals section={section} totalLabel="總額" />
      <MoneyLines lines={section.lines} />
    </section>
  )
}

function PaymentOverview({ money }: { money: ShareMoney }) {
  const hasLines = money.construction.lines.length + money.designFees.lines.length + money.advances.lines.length > 0
  if (!hasLines && !money.contractReady) {
    return null
  }
  return (
    <section className="card stack money-card" aria-labelledby="money-card-title">
      <h2 id="money-card-title">款項</h2>
      <dl className="money-card__summary">
        <div>
          <dt>已付合計</dt>
          <dd>
            <Money amount={money.paidTotal} />
          </dd>
        </div>
        <div>
          <dt>還要付合計</dt>
          <dd>
            <Money amount={money.remainingTotal} />
          </dd>
        </div>
      </dl>
      <Construction money={money} />
      <OtherSection id="money-design" title="設計費" section={money.designFees} note="另計，不含在工程款內。" />
      <OtherSection id="money-advances" title="代墊款" section={money.advances} note="設計師代您先付的費用，明細請看各請款單。" />
      <p className="hint">金額以設計師開立的請款單與收據為準，有疑問請直接詢問設計師。</p>
    </section>
  )
}

export default PaymentOverview
