import type { SettlementPaid, SettlementPayment } from '../../api/types.ts'
import { slashDate } from '../../lib/dateText.ts'
import { paidStanding } from '../../lib/settlementPaid.ts'
import Money from '../Money.tsx'
import '../../styles/settlement-paid.css'

function SettlementPaidCard({ paid, retention }: { paid: SettlementPaid; retention: SettlementPayment[] }) {
  const { title, amount, settled, left } = paidStanding(paid)
  const held = paid.retentionHeld ?? 0
  return (
    <section className={`settlement-paid${settled ? ' settlement-paid--settled' : ''}`} aria-labelledby="settlement-paid-title">
      <h2 id="settlement-paid-title" className="settlement-paid__title">
        {title}
      </h2>
      <p className="settlement-paid__amount">
        <Money amount={amount} />
      </p>
      <dl className="settlement-paid__rows">
        {paid.payments.map((payment, index) => (
          <div key={index}>
            <dt>
              {settled ? payment.name : `已付${payment.name}`}
              <small>
                {slashDate(payment.paidOn)} 收款
                {payment.receiptNo && <span className="settlement-paid__receipt">發票／收據 {payment.receiptNo}</span>}
              </small>
            </dt>
            {!(settled && payment.amount === amount) && (
              <dd>
                <Money amount={payment.amount} />
              </dd>
            )}
          </div>
        ))}
        {left.map((item) => (
          <div key={item.label}>
            <dt>{item.label}</dt>
            <dd>
              <Money amount={item.amount} />
            </dd>
          </div>
        ))}
        {held > 0 && (
          <div>
            <dt>
              保留款，日後再付
              <small>{[...new Set(retention.map(({ retentionMonths }) => `驗收後 ${retentionMonths} 個月`))].join('、')}</small>
            </dt>
            <dd>
              <Money amount={held} />
            </dd>
          </div>
        )}
      </dl>
    </section>
  )
}

export default SettlementPaidCard
