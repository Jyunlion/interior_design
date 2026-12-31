import type { PaymentMethod } from '../api/types.ts'
import { onlyDigits } from '../lib/format.ts'
import { paymentMethods } from '../lib/paymentText.ts'

type Props = {
  method: PaymentMethod
  accountLast5: string
  onMethod: (method: PaymentMethod) => void
  onAccountLast5: (accountLast5: string) => void
}

function PaymentMethodFields({ method, accountLast5, onMethod, onAccountLast5 }: Props) {
  return (
    <>
      <fieldset className="field payment-method">
        <legend>付款方式</legend>
        <div className="chip-row">
          {paymentMethods.map((option) => (
            <button
              key={option.value}
              type="button"
              className={`chip-link${method === option.value ? ' chip-link--active' : ''}`}
              aria-pressed={method === option.value}
              onClick={() => onMethod(option.value)}
            >
              {option.label}
            </button>
          ))}
        </div>
      </fieldset>
      {method === 'transfer' && (
        <label className="field">
          <span>帳號末五碼（選填）</span>
          <input
            className="input"
            inputMode="numeric"
            autoComplete="off"
            placeholder="業主匯款帳號後 5 碼"
            value={accountLast5}
            onChange={(e) => onAccountLast5(onlyDigits(e.target.value).slice(0, 5))}
          />
        </label>
      )}
    </>
  )
}

export default PaymentMethodFields
