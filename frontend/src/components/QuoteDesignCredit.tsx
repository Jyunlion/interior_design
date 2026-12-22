import type { Quote } from '../api/types.ts'
import { agreedDesignCredit } from '../lib/designCredit.ts'
import { unbrokenMoney } from '../lib/format.ts'
import '../styles/design-credit.css'

type Props = {
  quote: Quote
  applied: boolean
  credit: number
  warning: string
  onChange: (applied: boolean) => void
}

function QuoteDesignCredit({ quote, applied, credit, warning, onChange }: Props) {
  const signed = quote.signedDesignFee
  const agreed = agreedDesignCredit(quote)
  const saved = quote.designCredit ?? 0
  if (!signed) {
    return null
  }
  if (agreed === 0) {
    return saved > 0 ? (
      <p className="notice notice--warning">業主簽的委託單第 {signed.version} 版已沒有折抵，原本的 {unbrokenMoney(saved)} 拿掉了，總計跟著變多。</p>
    ) : null
  }
  const agreementChanged = quote.designCreditApplied && saved > 0 && saved !== credit && credit === agreed
  return (
    <section className="design-credit stack" aria-label="設計費折抵">
      <div className="design-credit__row">
        <p>
          <strong>{applied ? `設計費折抵 −${unbrokenMoney(credit)}` : `可折抵設計費 ${unbrokenMoney(agreed)}`}</strong>
          <span className="muted">業主簽過的委託單第 {signed.version} 版</span>
        </p>
        <button type="button" className={`button ${applied ? 'button--quiet' : 'button--primary'} button--small`} onClick={() => onChange(!applied)}>
          {applied ? '不折抵' : '折抵'}
        </button>
      </div>
      {applied && credit < agreed && <p className="text-warning">約定可折 {unbrokenMoney(agreed)}，報價不夠折，這版只折 {unbrokenMoney(credit)}，剩下的不退現金。</p>}
      {applied && agreementChanged && <p className="text-warning">委託單改版後，折抵從 {unbrokenMoney(saved)} 變成 {unbrokenMoney(credit)}。</p>}
      {applied && warning && <p className="text-warning">{warning}</p>}
      {signed.unpaid > 0 && <p className="hint">設計費還有 {unbrokenMoney(signed.unpaid)} 沒收，折抵後仍照各期請款。</p>}
    </section>
  )
}

export default QuoteDesignCredit
