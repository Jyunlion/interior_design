import type { ReactNode } from 'react'
import type { SettlementReceived, SettlementRecord } from '../../api/types.ts'
import { slashDate } from '../../lib/dateText.ts'
import { paidStanding } from '../../lib/settlementPaid.ts'
import Money from '../Money.tsx'
import '../../styles/settlement-paid.css'

function Row({ label, note, amount }: { label: string; note?: ReactNode; amount: number }) {
  return (
    <div>
      <dt>
        {label}
        {note && <small>{note}</small>}
      </dt>
      <dd>
        <Money amount={amount} />
      </dd>
    </div>
  )
}

export function ReceivedRows({ payments, prefix = '' }: { payments: SettlementReceived[]; prefix?: string }) {
  return payments.map((payment, index) => (
    <Row
      key={index}
      label={`${prefix}${payment.name}`}
      amount={payment.amount}
      note={
        <>
          {slashDate(payment.paidOn)} 收款
          {payment.receiptNo && <span className="settlement-paid__receipt">發票／收據 {payment.receiptNo}</span>}
        </>
      }
    />
  ))
}

type Props = { record: SettlementRecord; paid: NonNullable<SettlementRecord['paid']> }

function SettlementPaidCard({ record, paid }: Props) {
  const { title, amount, before, left } = paidStanding({ ...record, paid })
  const held = paid.retentionHeld ?? 0
  return (
    <section className="settlement-paid" aria-labelledby="settlement-paid-title">
      <h2 id="settlement-paid-title" className="settlement-paid__title">
        {title}
      </h2>
      <p className="settlement-paid__amount">
        <span className="settlement-paid__what">一共付了</span>
        <Money amount={amount} />
      </p>
      <dl className="settlement-paid__rows">
        {before > 0 && <Row label="結算前已付" amount={before} />}
        <ReceivedRows payments={paid.payments} />
        {left.map((item) => (
          <Row key={item.label} label={item.label} amount={item.amount} />
        ))}
        {held > 0 && <Row label="保留款，日後再付" note={[...new Set(record.settlement.retention.map(({ retentionMonths }) => `驗收後 ${retentionMonths} 個月`))].join('、')} amount={held} />}
      </dl>
    </section>
  )
}

export default SettlementPaidCard
