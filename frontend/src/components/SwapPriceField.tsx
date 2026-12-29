import { useId } from 'react'
import { unbrokenMoney } from '../lib/format.ts'
import { needsAmount, priceChoices, untaxedNote } from '../lib/selectionPrice.ts'
import { maxUnit, swapTotal, type SwapPriceForm } from '../lib/selectionSwap.ts'
import type { useFieldError } from '../lib/useFieldError.ts'
import ErrorText from './ErrorText.tsx'
import MoneyReading from './MoneyReading.tsx'
import SeenBy from './SeenBy.tsx'

type Field = 'amount' | 'quantity' | 'unit'

type Props = {
  value: SwapPriceForm
  taxRate: number
  signed: boolean
  field: ReturnType<typeof useFieldError<Field>>
  onChange: (value: SwapPriceForm) => void
}

function SwapPriceField({ value, taxRate, signed, field, onChange }: Props) {
  const labelId = useId()
  const extra = value.choice === 'extra'
  const verb = extra ? '加' : '減'
  const counted = value.quantity.trim() !== ''
  const total = swapTotal(value)

  function change(patch: Partial<SwapPriceForm>) {
    ;(Object.keys(patch) as (keyof SwapPriceForm)[]).forEach((key) => key !== 'choice' && field.clear(key))
    onChange({ ...value, ...patch })
  }

  return (
    <div className="field">
      <span id={labelId}>
        和原本那款差多少
        <SeenBy who="client" />
      </span>
      <div className="chip-row" role="group" aria-labelledby={labelId}>
        {priceChoices.map(({ key, label }) => (
          <button key={key} type="button" className={`chip-link${value.choice === key ? ' chip-link--active' : ''}`} aria-pressed={value.choice === key} onClick={() => change({ choice: key })}>
            {key === 'included' ? '同價' : label}
          </button>
        ))}
      </div>
      {needsAmount(value.choice) && (
        <>
          <div className="swap-price">
            <label className="field">
              <span>{counted ? `每${value.unit.trim() || '單位'}${verb}多少` : `總共${verb}多少`}</span>
              <input className="input" inputMode="numeric" placeholder={counted ? '例：800' : '例：12000'} value={value.amount} onChange={(e) => change({ amount: e.target.value })} {...field.control('amount')} />
            </label>
            <label className="field">
              <span>數量</span>
              <input className="input" inputMode="decimal" placeholder="可不填" value={value.quantity} onChange={(e) => change({ quantity: e.target.value })} {...field.control('quantity')} />
            </label>
            <label className="field">
              <span>單位</span>
              <input className="input" maxLength={maxUnit} placeholder="坪" value={value.unit} onChange={(e) => change({ unit: e.target.value })} {...field.control('unit')} />
            </label>
          </div>
          {(['amount', 'quantity', 'unit'] as const).map((name) => (
            <ErrorText key={name} message={field.message(name)} id={field.errorId(name)} />
          ))}
          <MoneyReading text={value.amount} explained={field.message('amount') !== ''} />
          <p className="hint">
            {total !== null && (
              <strong>
                共{total < 0 ? '減' : '加'} {unbrokenMoney(Math.abs(total))}
                {untaxedNote(taxRate)}。
              </strong>
            )}
            業主簽了{signed ? '變更單' : '報價'}才算數。
          </p>
        </>
      )}
    </div>
  )
}

export default SwapPriceField
