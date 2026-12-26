import type { ReactNode } from 'react'
import type { ClientRefund, Settlement, SettlementPayment } from '../api/types.ts'
import { slashDate } from '../lib/dateText.ts'
import { formatMoney } from '../lib/format.ts'
import { refundedTotal } from '../lib/settlement.ts'
import { refundHowText } from '../lib/refundText.ts'

type RowProps = { label: ReactNode; note?: string; amount: number; signed?: boolean; tone?: 'total' | 'due' }

function signedMoney(amount: number): string {
  return amount > 0 ? `+${formatMoney(amount)}` : formatMoney(amount)
}

function Row({ label, note, amount, signed = false, tone }: RowProps) {
  return (
    <div className={`statement__row${tone ? ` statement__row--${tone}` : ''}`}>
      <dt>
        <span>{label}</span>
        {note && <small>{note}</small>}
      </dt>
      <dd>
        <span className="money">{signed ? signedMoney(amount) : formatMoney(amount)}</span>
      </dd>
    </div>
  )
}

function paidNote(payment: SettlementPayment): string {
  return [payment.paidOn && `${slashDate(payment.paidOn)} 收款`, payment.receiptNo && `發票／收據 ${payment.receiptNo}`].filter(Boolean).join('・')
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="statement__section">
      <h2 className="statement__title">{title}</h2>
      <dl className="statement__rows">{children}</dl>
    </section>
  )
}

function DesignFees({ settlement }: { settlement: Settlement }) {
  if (settlement.designFees.length === 0) {
    return null
  }
  return (
    <Section title="設計費（另計，不含在工程款）">
      {settlement.designFees.map((fee, index) => (
        <Row key={index} label={fee.name} note={fee.paidOn ? paidNote(fee) : '尚未收款'} amount={fee.amount} />
      ))}
      <Row label="設計費合計" amount={settlement.designFeeTotal} tone="total" />
      <Row label="已收設計費" amount={settlement.designPaidTotal} />
      <Row label="設計費尚餘" amount={settlement.designBalance} tone="total" />
    </Section>
  )
}

function Advances({ settlement }: { settlement: Settlement }) {
  const advances = settlement.advances ?? []
  if (advances.length === 0) {
    return null
  }
  return (
    <Section title="代墊款（另計，不含在工程款）">
      {advances.map((advance, index) => (
        <Row key={index} label={[advance.payee, advance.note].filter(Boolean).join(' ')} note={`${slashDate(advance.spentOn)} 代墊`} amount={advance.amount} />
      ))}
      <Row label="代墊款合計" amount={settlement.advanceTotal ?? 0} tone="total" />
      {(settlement.advancePayments ?? []).map((payment, index) => (
        <Row key={`paid-${index}`} label={`已收 ${payment.name}`} note={paidNote(payment)} amount={-payment.paidAmount} />
      ))}
      <Row label="代墊款尚餘" amount={settlement.advanceBalance ?? 0} tone="total" />
    </Section>
  )
}

const overpaidNote = '多收的款項會再與您確認退還或抵扣方式'

function DueRows({ settlement, refunds }: { settlement: Settlement; refunds: ClientRefund[] }) {
  if (refunds.length === 0) {
    return settlement.dueNow >= 0 ? (
      <Row label="本次應付尾款" amount={settlement.dueNow} tone="due" />
    ) : (
      <Row label="溢收金額" note={overpaidNote} amount={-settlement.dueNow} tone="due" />
    )
  }
  const after = settlement.dueNow + refundedTotal(refunds)
  return (
    <>
      {settlement.dueNow >= 0 ? <Row label="本次應付尾款" amount={settlement.dueNow} /> : <Row label="溢收金額" amount={-settlement.dueNow} />}
      {refunds.map((refund) => (
        <Row key={refund.id} label="已退款" note={`${slashDate(refund.refundedOn)} ${refundHowText(refund)}`} amount={refund.amount} />
      ))}
      {after < 0 && <Row label="尚未退還" note={overpaidNote} amount={-after} tone="due" />}
      {after === 0 && <Row label="溢收已全數退還" amount={0} tone="due" />}
      {after > 0 && <Row label="退款後應付" amount={after} tone="due" />}
    </>
  )
}

function balanceLabel(settlement: Settlement): string {
  const waived = (settlement.waivedTotal ?? 0) > 0
  if (settlement.balance < 0) {
    return waived ? '已收 + 折讓 − 結算工程總價' : '已收 − 結算工程總價'
  }
  return waived ? '結算工程總價 − 已收 − 折讓' : '結算工程總價 − 已收'
}

function SettlementStatement({ settlement, refunds = [] }: { settlement: Settlement; refunds?: ClientRefund[] }) {
  const { quote } = settlement
  const overpaid = settlement.balance < 0
  return (
    <div className="statement">
      <Section title="一、工程合約">
        <Row label={`報價第 ${quote.version} 版小計`} amount={quote.subtotal} />
        {quote.discount > 0 && <Row label="優惠折扣" amount={-quote.discount} />}
        {(quote.designCredit ?? 0) > 0 && <Row label="設計費折抵" note="依設計委託單約定" amount={-(quote.designCredit ?? 0)} />}
        {(quote.tax ?? 0) !== 0 && <Row label="營業稅 5%" amount={quote.tax ?? 0} />}
        <Row label={(quote.tax ?? 0) !== 0 ? '合約金額（含稅）' : '合約金額'} amount={quote.total} tone="total" />
      </Section>
      <Section title="二、追加減">
        {settlement.changes.length === 0 && <Row label="無追加減" amount={0} />}
        {settlement.changes.map((change) => (
          <Row
            key={change.number}
            label={`變更單 #${change.number} ${change.title}`}
            note={change.decidedOn && `${slashDate(change.decidedOn)} 簽認`}
            amount={change.total}
            signed
          />
        ))}
        {settlement.addedTotal !== 0 && <Row label="追加合計" amount={settlement.addedTotal} signed />}
        {settlement.deductedTotal !== 0 && <Row label="追減合計" amount={settlement.deductedTotal} signed />}
        <Row label="結算工程總價" note="合約金額＋追加減" amount={settlement.contractTotal} tone="total" />
      </Section>
      <Section title="三、已收工程款">
        {settlement.payments.length === 0 && <Row label="尚未收款" amount={0} />}
        {settlement.payments.map((payment, index) => (
          <Row key={index} label={payment.name} note={paidNote(payment)} amount={payment.paidAmount} />
        ))}
        <Row label="已收合計" amount={settlement.paidTotal} tone="total" />
      </Section>
      <Section title={overpaid ? '四、溢收' : '四、尾款'}>
        {(settlement.waivedTotal ?? 0) > 0 && <Row label="設計師折讓（不再收取）" amount={-(settlement.waivedTotal ?? 0)} />}
        <Row label={balanceLabel(settlement)} amount={Math.abs(settlement.balance)} />
        {settlement.retentionHeld > 0 && (
          <Row
            label="其中保留款，日後再收"
            note={settlement.retention.map((r) => `${r.name}：驗收後 ${r.retentionMonths} 個月`).join('、')}
            amount={-settlement.retentionHeld}
          />
        )}
        <DueRows settlement={settlement} refunds={refunds} />
      </Section>
      <DesignFees settlement={settlement} />
      <Advances settlement={settlement} />
    </div>
  )
}

export default SettlementStatement
